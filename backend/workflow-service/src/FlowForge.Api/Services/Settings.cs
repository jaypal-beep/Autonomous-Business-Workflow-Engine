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

/// <summary>Stored AI settings. Provider and key state come from the AI service itself. Defaults apply to older stored rows.</summary>
public sealed record AiPrefs(string Model, bool Gujarati, bool AutoFix, int MaxSteps, double Temperature = 0.1, int TimeoutSec = 90);

public sealed record Holiday(string Date, string Name);

/// <summary>SLA working calendar (FR-015). WorkingDays: 0 = Sunday … 6 = Saturday.</summary>
public sealed record SlaCalendar(int[] WorkingDays, Holiday[] Holidays)
{
    public static readonly SlaCalendar Default = new([1, 2, 3, 4, 5, 6], []);

    /// <summary>India has one time zone and no daylight saving, so a fixed offset decides which day it is.</summary>
    private static readonly TimeSpan India = TimeSpan.FromHours(5.5);

    /// <summary><paramref name="days"/> working days after <paramref name="from"/>, at the same time of day.</summary>
    public DateTime AddWorkingDays(DateTime fromUtc, int days)
    {
        var work = WorkingDays.ToHashSet();
        var off = Holidays.Select(h => h.Date).ToHashSet();
        if (work.Count == 0) return fromUtc.AddDays(days);
        var local = fromUtc + India;
        for (var added = 0; added < days;)
        {
            local = local.AddDays(1);
            if (work.Contains((int)local.DayOfWeek) && !off.Contains(local.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture))) added++;
        }
        return local - India;
    }
}

/// <summary>Tenant settings kept in <c>app_setting</c>; a missing row means the default below.</summary>
public static class Settings
{
    private sealed record Def(string Label, string Description, object Default, string? Unit, int? Min, int? Max);

    private static readonly Dictionary<string, Def> Policies = new()
    {
        ["maxSlaDays"] = new("Longest time limit for one step", "Steps with a longer limit fail the checks.", 30, "days", 1, 90),
        ["maxTotalDays"] = new("Longest total time for a service", "The statutory maximum. Policy P-LIC-05 flags workflows whose longest route takes longer.", 45, "days", 5, 180),
        ["gujaratiNames"] = new("Gujarati name required for every step", "Steps people work on must have a Gujarati name, or the checks fail.", false, null, null, null),
    };

    public static readonly string[] Models = ["gpt-4.1", "gpt-4.1-mini"];
    private static readonly AiPrefs AiDefault = new("gpt-4.1", true, true, 30);
    private const string AiKey = "ai";
    private const string CalendarKey = "sla_calendar";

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
        if (next.Temperature is < 0 or > 1 || double.IsNaN(next.Temperature)) throw new BadRequestException("Creativity must be from 0 to 1.");
        if (next.TimeoutSec is < 5 or > 120) throw new BadRequestException("Wait for a reply must be from 5 to 120 seconds.");
        var old = await AiAsync(c, tx);
        if (old == next) return old;
        await WriteAsync(c, tx, AiKey, next, user);
        await Audit.WriteAsync(c, tx, user, "CHANGE_AI_SETTINGS", "SETTINGS", AiKey, null, new { from = old, to = next });
        return next;
    }

    public static async Task<SlaCalendar> CalendarAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null)
    {
        var stored = await ReadAsync(c, tx);
        return stored.TryGetValue(CalendarKey, out var e) ? e.Deserialize<SlaCalendar>(Json.Options) ?? SlaCalendar.Default : SlaCalendar.Default;
    }

    public static async Task<SlaCalendar> SaveCalendarAsync(NpgsqlConnection c, NpgsqlTransaction tx, SlaCalendar? next, string user)
    {
        if (next?.WorkingDays is null || next.WorkingDays.Length == 0) throw new BadRequestException("Choose at least one working day.");
        if (next.WorkingDays.Any(d => d is < 0 or > 6) || next.WorkingDays.Distinct().Count() != next.WorkingDays.Length)
            throw new BadRequestException("Working days must be 0 (Sunday) to 6 (Saturday), each once.");
        var holidays = next.Holidays ?? [];
        if (holidays.Length > 100) throw new BadRequestException("Add at most 100 holidays.");
        foreach (var h in holidays)
        {
            if (h is null || !DateOnly.TryParseExact(h.Date, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.None, out _))
                throw new BadRequestException("Each holiday needs a date like 2027-01-26.");
            if ((h.Name?.Trim().Length ?? 0) is < 2 or > 80) throw new BadRequestException($"The holiday on {h.Date} needs a name of 2 to 80 characters.");
        }
        if (holidays.Select(h => h.Date).Distinct().Count() != holidays.Length) throw new BadRequestException("Each holiday date can be listed only once.");
        var clean = new SlaCalendar(next.WorkingDays.Order().ToArray(),
            holidays.Select(h => new Holiday(h.Date, h.Name.Trim())).OrderBy(h => h.Date, StringComparer.Ordinal).ToArray());
        var old = await CalendarAsync(c, tx);
        await WriteAsync(c, tx, CalendarKey, clean, user);
        await Audit.WriteAsync(c, tx, user, "CHANGE_SLA_CALENDAR", "SETTINGS", CalendarKey, null, new
        {
            from = new { workingDays = old.WorkingDays, holidays = old.Holidays.Length },
            to = new { workingDays = clean.WorkingDays, holidays = clean.Holidays.Length },
        });
        return clean;
    }
}
