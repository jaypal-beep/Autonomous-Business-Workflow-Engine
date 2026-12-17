using System.Text.Json;
using Dapper;
using FlowForge.Api.Common;
using FlowForge.Api.Data;
using FlowForge.Api.Model;
using Npgsql;

namespace FlowForge.Api.Services;

/// <summary>A tenant policy as the admin screen shows it. Value is a number or a bool.</summary>
public sealed record Policy(string Key, string Label, string Description, object Value, string? Unit = null, int? Min = null, int? Max = null);

/// <summary>Policy values every new version is checked against (see <see cref="PolicyCheck"/>).</summary>
public sealed record PolicyValues(int MaxSlaDays, int MaxTotalDays, bool GujaratiNames);

/// <summary>Stored AI settings. Provider, model in use and key state come from the AI service itself.</summary>
public sealed record AiPrefs(string Model, bool Gujarati, bool AutoFix, int MaxSteps);

/// <summary>Tenant settings kept in <c>app_setting</c>; a missing row means the default below.</summary>
public static class Settings
{
    private sealed record Def(string Label, string Description, object Default, string? Unit, int? Min, int? Max);

    private static readonly Dictionary<string, Def> Policies = new()
    {
        ["maxSlaDays"] = new("Longest time limit for one step", "Steps with a longer limit fail the checks.", 30, "days", 1, 90),
        ["maxTotalDays"] = new("Longest total time for a service", "Workflows whose longest route takes more days fail the checks.", 45, "days", 5, 180),
        ["gujaratiNames"] = new("Gujarati name required for every step", "Steps people work on must have a Gujarati name, or the checks fail.", false, null, null, null),
    };

    public static readonly string[] Models = ["gpt-4.1", "gpt-4.1-mini"];
    private static readonly AiPrefs AiDefault = new("gpt-4.1", true, true, 30);
    private const string AiKey = "ai";

    private sealed class Row
    {
        public string Key { get; set; } = "";
        public string Value { get; set; } = "";
    }

    private static async Task<Dictionary<string, JsonElement>> ReadAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null)
    {
        var rows = await c.QueryAsync<Row>("select key, value::text as value from app_setting where tenant_id = 'default'", transaction: tx);
        return rows.ToDictionary(r => r.Key, r => JsonDocument.Parse(r.Value).RootElement.Clone());
    }

    private static async Task WriteAsync(NpgsqlConnection c, NpgsqlTransaction tx, string key, object value, string user) =>
        await c.ExecuteAsync("""
            insert into app_setting (key, value, updated_by) values (@key, @value::jsonb, @user)
            on conflict (tenant_id, key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()
            """, new { key, value = Json.Write(value), user }, tx);

    public static async Task<List<Policy>> PoliciesAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null)
    {
        var stored = await ReadAsync(c, tx);
        return Policies.Select(p =>
        {
            object value = p.Value.Default;
            if (stored.TryGetValue(p.Key, out var e))
                value = p.Value.Default is bool ? e.ValueKind == JsonValueKind.True : e.TryGetInt32(out var n) ? n : p.Value.Default;
            return new Policy(p.Key, p.Value.Label, p.Value.Description, value, p.Value.Unit, p.Value.Min, p.Value.Max);
        }).ToList();
    }

    public static async Task<PolicyValues> PolicyValuesAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null)
    {
        var p = (await PoliciesAsync(c, tx)).ToDictionary(x => x.Key, x => x.Value);
        return new PolicyValues((int)p["maxSlaDays"], (int)p["maxTotalDays"], (bool)p["gujaratiNames"]);
    }

    /// <summary>Saves the given policy values and logs each change. Unknown keys and out-of-range numbers are refused.</summary>
    public static async Task SavePoliciesAsync(NpgsqlConnection c, NpgsqlTransaction tx, Dictionary<string, JsonElement> values, string user)
    {
        var current = (await PoliciesAsync(c, tx)).ToDictionary(x => x.Key);
        foreach (var (key, e) in values)
        {
            if (!Policies.TryGetValue(key, out var def)) throw new BadRequestException($"There is no policy called \"{key}\".");
            object value;
            if (def.Default is bool)
            {
                if (e.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) throw new BadRequestException($"\"{def.Label}\" must be on or off.");
                value = e.GetBoolean();
            }
            else
            {
                if (!e.TryGetInt32(out var n) || n < def.Min || n > def.Max)
                    throw new BadRequestException($"\"{def.Label}\" must be a whole number from {def.Min} to {def.Max}.");
                value = n;
            }
            var old = current[key].Value;
            if (Equals(old, value)) continue;
            await WriteAsync(c, tx, key, value, user);
            await Audit.WriteAsync(c, tx, user, "CHANGE_POLICY", "POLICY", key, null, new { label = def.Label, from = Show(old, def), to = Show(value, def) });
        }
    }

    private static string Show(object v, Def d) => v is bool b ? (b ? "on" : "off") : $"{v} {d.Unit}".Trim();

    public static async Task<AiPrefs> AiAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null)
    {
        var stored = await ReadAsync(c, tx);
        return stored.TryGetValue(AiKey, out var e) ? e.Deserialize<AiPrefs>(Json.Options) ?? AiDefault : AiDefault;
    }

    public static async Task<AiPrefs> SaveAiAsync(NpgsqlConnection c, NpgsqlTransaction tx, AiPrefs next, string user)
    {
        if (!Models.Contains(next.Model)) throw new BadRequestException($"Choose one of these models: {string.Join(", ", Models)}.");
        if (next.MaxSteps is < 5 or > 60) throw new BadRequestException("Most steps in one workflow must be from 5 to 60.");
        var old = await AiAsync(c, tx);
        if (old == next) return old;
        await WriteAsync(c, tx, AiKey, next, user);
        await Audit.WriteAsync(c, tx, user, "CHANGE_AI_SETTINGS", "SETTINGS", AiKey, null, new { from = old, to = next });
        return next;
    }
}

/// <summary>Tenant policies (admin screen) on top of the structural checks in <see cref="ModelValidator"/>.</summary>
public static class PolicyCheck
{
    public static List<Issue> Validate(ProcessModel pm, PolicyValues p, int maxSteps)
    {
        var issues = new List<Issue>();
        if (pm.StepList.Count > maxSteps)
            issues.Add(Issue.Error("P-01", null, $"This workflow has {pm.StepList.Count} steps. The most allowed is {maxSteps}."));
        foreach (var s in pm.StepList.Where(s => s.Type == StepType.UserTask))
        {
            if (s.SlaDays > p.MaxSlaDays)
                issues.Add(Issue.Error("P-02", s.Id, $"\"{s.NameEn}\" has {s.SlaDays} days. The longest time limit for one step is {p.MaxSlaDays} days."));
            if (p.GujaratiNames && string.IsNullOrWhiteSpace(s.NameGu))
                issues.Add(Issue.Error("P-03", s.Id, $"\"{s.NameEn}\" needs a Gujarati name."));
        }
        var total = LongestRouteDays(pm);
        if (total > p.MaxTotalDays)
            issues.Add(Issue.Error("P-04", null, $"The longest route takes {total} days. A service may take at most {p.MaxTotalDays} days."));
        return issues;
    }

    /// <summary>Most time-limit days on any route from the start to an end, without going round a loop twice.</summary>
    internal static int LongestRouteDays(ProcessModel pm)
    {
        var steps = pm.StepList.GroupBy(s => s.Id).ToDictionary(g => g.Key, g => g.First());
        var outs = pm.FlowList.GroupBy(f => f.Source).ToDictionary(g => g.Key, g => g.Select(f => f.Target).ToList());
        var start = pm.StepList.FirstOrDefault(s => s.Type == StepType.Start);
        if (start is null) return 0;
        var best = 0;
        var seen = new HashSet<string>();
        var budget = 20_000; // the graphs are small; this only guards against a pathological model
        void Walk(string id, int days)
        {
            if (--budget < 0 || !steps.TryGetValue(id, out var s) || !seen.Add(id)) return;
            days += s.SlaDays ?? 0;
            best = Math.Max(best, days);
            foreach (var next in outs.GetValueOrDefault(id) ?? []) Walk(next, days);
            seen.Remove(id);
        }
        Walk(start.Id, 0);
        return best;
    }
}
