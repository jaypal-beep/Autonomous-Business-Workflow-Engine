using System.Globalization;
using System.Text.RegularExpressions;

namespace FlowForge.Workflow.Model;

/// <summary>
/// Decision rules are simple comparisons joined by &amp;&amp; / ||, e.g. <c>shopArea &gt; 500 &amp;&amp; docsComplete == true</c>.
/// Rules come from the AI, so anything outside this grammar (calls, brackets, ${}, code) is rejected, and rules are
/// evaluated by this class directly: model output is never compiled or executed.
/// </summary>
public static partial class Conditions
{
    public enum ValueType { Number, Boolean, Text }

    public sealed record Comparison(string Variable, string Op, object Value, ValueType Type)
    {
        /// <summary>A value for <see cref="Variable"/> that makes this comparison true (yes) or false.</summary>
        public object Pick(bool yes) => Type switch
        {
            ValueType.Boolean => (Op == "==") == yes ? Value : !(bool)Value,
            ValueType.Text => (Op == "==") == yes ? Value : "other",
            _ => PickNumber(yes),
        };

        private object PickNumber(bool yes)
        {
            var n = (decimal)Value;
            var v = Op switch
            {
                ">" => yes ? n + 1 : n,
                ">=" => yes ? n : n - 1,
                "<" => yes ? n - 1 : n,
                "<=" => yes ? n : n + 1,
                "==" => yes ? n : n + 1,
                _ => yes ? n + 1 : n, // !=
            };
            return Values.Normalise(v);
        }

        public bool Test(IReadOnlyDictionary<string, object?> vars)
        {
            if (!vars.TryGetValue(Variable, out var actual) || actual is null) return false;
            switch (Type)
            {
                case ValueType.Boolean:
                    if (actual is not bool b) return false;
                    return Op switch { "==" => b == (bool)Value, "!=" => b != (bool)Value, _ => false };
                case ValueType.Text:
                    var s = Convert.ToString(actual, CultureInfo.InvariantCulture) ?? "";
                    return Op switch { "==" => s == (string)Value, "!=" => s != (string)Value, _ => false };
                default:
                    if (!Values.TryNumber(actual, out var a)) return false;
                    var n = (decimal)Value;
                    return Op switch
                    {
                        "==" => a == n, "!=" => a != n, ">" => a > n, ">=" => a >= n, "<" => a < n, "<=" => a <= n, _ => false,
                    };
            }
        }
    }

    private const string Ident = "[A-Za-z][A-Za-z0-9_]{0,63}";
    private const string Literal = @"(?:-?\d{1,12}(?:\.\d{1,6})?|true|false|'[A-Za-z0-9 _\-]{0,64}')";
    private const string Cmp = @"\s*" + Ident + @"\s*(?:==|!=|>=|<=|>|<)\s*" + Literal + @"\s*";

    [GeneratedRegex("^" + Cmp + @"(?:(?:&&|\|\|)" + Cmp + ")*$")]
    private static partial Regex Whole();

    [GeneratedRegex("(" + Ident + @")\s*(==|!=|>=|<=|>|<)\s*(" + Literal + ")")]
    private static partial Regex One();

    public static bool IsSafe(string? condition) =>
        condition is not null && condition.Length <= 300 && Whole().IsMatch(condition);

    /// <summary>Comparisons in order; empty for blank or unsafe conditions.</summary>
    public static IReadOnlyList<Comparison> Parse(string? condition)
    {
        if (!IsSafe(condition)) return [];
        var list = new List<Comparison>();
        foreach (Match m in One().Matches(condition!))
            list.Add(ToComparison(m));
        return list;
    }

    /// <summary>Evaluates a safe condition (&amp;&amp; binds tighter than ||). Unsafe or blank conditions are false.</summary>
    public static bool Evaluate(string? condition, IReadOnlyDictionary<string, object?> vars)
    {
        if (!IsSafe(condition)) return false;
        foreach (var orPart in condition!.Split("||"))
        {
            var all = true;
            foreach (var andPart in orPart.Split("&&"))
            {
                var m = One().Match(andPart);
                if (!m.Success || !ToComparison(m).Test(vars)) { all = false; break; }
            }
            if (all) return true;
        }
        return false;
    }

    private static Comparison ToComparison(Match m)
    {
        var lit = m.Groups[3].Value;
        if (lit is "true" or "false")
            return new Comparison(m.Groups[1].Value, m.Groups[2].Value, lit == "true", ValueType.Boolean);
        if (lit.StartsWith('\''))
            return new Comparison(m.Groups[1].Value, m.Groups[2].Value, lit[1..^1], ValueType.Text);
        return new Comparison(m.Groups[1].Value, m.Groups[2].Value, decimal.Parse(lit, CultureInfo.InvariantCulture), ValueType.Number);
    }
}

/// <summary>Workflow variable values: numbers are stored as long when whole, double otherwise.</summary>
public static class Values
{
    public static object Normalise(decimal d) => d == decimal.Truncate(d) ? (object)(long)d : (double)d;

    public static bool TryNumber(object? v, out decimal n)
    {
        switch (v)
        {
            case long l: n = l; return true;
            case int i: n = i; return true;
            case double d: n = (decimal)d; return true;
            case decimal m: n = m; return true;
            case string s: return decimal.TryParse(s, NumberStyles.Number, CultureInfo.InvariantCulture, out n);
            default: n = 0; return false;
        }
    }
}
