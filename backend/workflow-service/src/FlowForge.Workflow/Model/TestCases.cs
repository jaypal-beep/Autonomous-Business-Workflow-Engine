using System.Text.RegularExpressions;

namespace FlowForge.Workflow.Model;

/// <summary>
/// Test cases derived from the decision rules (FR-006): a "main path" where every variable's first rule holds,
/// then one case per variable with that variable on the other side of its boundary.
/// </summary>
public static partial class TestCases
{
    public sealed record TestCase(string Name, Dictionary<string, object?> Variables);

    private const int Max = 8;

    public static List<TestCase> Derive(ProcessModel pm)
    {
        var first = FirstComparisons(pm);
        var main = Baseline(pm);
        var cases = new List<TestCase> { new("Main path", main) };
        foreach (var c in first.Values)
        {
            if (cases.Count >= Max) break;
            var vars = new Dictionary<string, object?>(main);
            var other = c.Pick(false);
            vars[c.Variable] = other;
            cases.Add(new TestCase($"{Humanise(c.Variable)} = {Format(other)}", vars));
        }
        return cases;
    }

    /// <summary>Values that make each variable's first comparison true.</summary>
    public static Dictionary<string, object?> Baseline(ProcessModel pm) =>
        FirstComparisons(pm).ToDictionary(kv => kv.Key, kv => (object?)kv.Value.Pick(true));

    private static Dictionary<string, Conditions.Comparison> FirstComparisons(ProcessModel pm)
    {
        var first = new Dictionary<string, Conditions.Comparison>();
        foreach (var f in pm.FlowList)
            foreach (var c in Conditions.Parse(f.Condition))
                first.TryAdd(c.Variable, c);
        return first;
    }

    [GeneratedRegex("([a-z0-9])([A-Z])")]
    private static partial Regex Camel();

    /// <summary>camelCase key → "Camel case" label.</summary>
    public static string Humanise(string key)
    {
        var s = Camel().Replace(key, "$1 $2").Replace('_', ' ').ToLowerInvariant();
        return char.ToUpperInvariant(s[0]) + s[1..];
    }

    private static string Format(object v) => v switch { bool b => b ? "true" : "false", _ => Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) ?? "" };
}
