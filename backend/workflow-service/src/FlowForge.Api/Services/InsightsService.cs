using System.Text.Json;
using Dapper;
using FlowForge.Api.Data;
using Npgsql;

namespace FlowForge.Api.Services;

/// <summary>One line of the audit trail, written for people: "Meena Shah approved Trade Licence v2 · Looks right."</summary>
public sealed record AuditLine(DateTime At, string Actor, string Action, string Target, string? Detail, int? Version = null, string? Ip = null);

public sealed record ProcessInsight(string Key, string Name, double? ConfigHours, DateTime? LastDeployedAt);
public sealed record ConfigTime(double? MedianHours, double TargetHours);
public sealed record FirstPass(int Passed, int Total);
public sealed record Insights(string Scope, ConfigTime ConfigTime, FirstPass FirstPass, int Deployments30d, int Rejections30d,
                              List<ProcessInsight> Processes, List<AuditLine> Activity);

/// <summary>Reads <c>audit_event</c> back as readable lines. <paramref name="owner"/> limits it to that person's workflows.</summary>
public static class AuditFeed
{
    private sealed class Row
    {
        public DateTime At { get; set; }
        public string Actor { get; set; } = "";
        public string Action { get; set; } = "";
        public string Entity { get; set; } = "";
        public string? EntityId { get; set; }
        public string Details { get; set; } = "{}";
        public string? ProcessName { get; set; }
        public int? Version { get; set; }
        public string? Ip { get; set; }
    }

    public static async Task<List<AuditLine>> ReadAsync(NpgsqlConnection c, string? owner, int limit)
    {
        var rows = await c.QueryAsync<Row>("""
            select a.at, coalesce(u.name, a.actor_id) as actor, a.action, a.entity, a.entity_id, a.details::text as details,
                   p.name as process_name, v.number as version, a.ip
            from audit_event a
            left join app_user u on u.tenant_id = a.tenant_id and u.username = a.actor_id
            left join process_version v on v.id = a.version_id
            left join process p on p.id = v.process_id
            where a.tenant_id = 'default'
              and (@owner::text is null or p.owner_id = @owner::text)
            order by a.at desc, a.id desc
            limit @limit
            """, new { owner, limit });
        return rows.Select(Line).ToList();
    }

    private static AuditLine Line(Row r)
    {
        using var doc = JsonDocument.Parse(r.Details);
        var d = doc.RootElement;
        string? Text(string name) =>
            d.ValueKind == JsonValueKind.Object && d.TryGetProperty(name, out var v) && v.ValueKind != JsonValueKind.Null
                ? (v.ValueKind == JsonValueKind.String ? v.GetString() : v.GetRawText()) is { Length: > 0 } s ? s : null
                : null;
        var workflow = r.ProcessName is null ? r.EntityId ?? "" : r.Version is null ? r.ProcessName : $"{r.ProcessName} v{r.Version}";
        var (action, target, detail) = r.Action switch
        {
            "GENERATE" => ("drafted", workflow, null),
            "CHAT" => ("changed by chat", workflow, null),
            "UNDO" => ("restored an earlier version of", workflow, null),
            "FIX" or "MANUAL" => ("edited", workflow, null),
            "TEST" => ("tested", workflow, Text("status") == "PASSED" ? "passed" : "failed"),
            "SUBMIT" => ("sent for approval", workflow, Text("comment")),
            "APPROVE" => ("approved", workflow, Text("comment")),
            "RETURN" => ("returned", workflow, Text("comment")),
            "GO_LIVE" => ("made live", workflow, null),
            "START" => ("started application", r.EntityId ?? "", r.ProcessName),
            "COMPLETE_TASK" => ("worked on application", r.EntityId ?? "", r.ProcessName),
            "CHANGE_POLICY" => ("changed policy", Text("label") ?? r.EntityId ?? "", $"{Text("from")} → {Text("to")}"),
            "CHANGE_AI_SETTINGS" => ("changed", "AI settings", null),
            "CLAIM_TASK" => ("picked up a task on", r.EntityId ?? "", r.ProcessName),
            "CHANGE_ACCESS" => ("changed access for", Text("name") ?? r.EntityId ?? "", null),
            "CHANGE_ROLE" => (d.TryGetProperty("from", out var f) && f.ValueKind == JsonValueKind.Null ? "added role" : "changed role",
                              Text("name") ?? r.EntityId ?? "", r.EntityId),
            "ADD_DEPARTMENT" => ("added department", Text("name") ?? "", null),
            "CHANGE_DEPARTMENT" => ("changed department", Text("name") ?? "", null),
            "CHANGE_POLICY_RULE" => ("changed policy rule", r.EntityId ?? "", Change(d)),
            "CHANGE_SLA_CALENDAR" => ("changed", "working calendar", null),
            "ADD_USER" => ("added", Text("name") ?? r.EntityId ?? "", Text("role")),
            "USER_ACCESS" => (Text("active") == "true" ? "turned on access for" : "turned off access for", Text("name") ?? r.EntityId ?? "", null),
            _ => (r.Action.Replace('_', ' ').ToLowerInvariant(), workflow, null),
        };
        return new AuditLine(r.At, r.Actor, action, target, detail, r.Version, r.Ip);
    }

    /// <summary>{ from: { severity, active }, to: {...} } → "ERROR, on → WARNING, off".</summary>
    private static string? Change(JsonElement d)
    {
        static string Side(JsonElement e) => e.ValueKind != JsonValueKind.Object ? "-" :
            $"{(e.TryGetProperty("severity", out var s) ? s.GetString() : "?")}, {(e.TryGetProperty("active", out var a) && a.ValueKind == JsonValueKind.True ? "on" : "off")}";
        return d.TryGetProperty("from", out var f) && d.TryGetProperty("to", out var t) ? $"{Side(f)} → {Side(t)}" : null;
    }
}

/// <summary>Overview KPIs (SRS FR-016 / S-10). Contract: docs/handoff/insights-api.md.</summary>
public sealed class InsightsService(NpgsqlDataSource db)
{
    private const double TargetHours = 2;

    private sealed class ProcessRowDb
    {
        public string Key { get; set; } = "";
        public string Name { get; set; } = "";
        public double? ConfigHours { get; set; }
        public DateTime? LastDeployedAt { get; set; }
    }

    private sealed class Counts
    {
        public int Passed { get; set; }
        public int Total { get; set; }
        public int Deployments { get; set; }
        public int Rejections { get; set; }
    }

    /// <summary>owner: only that person's workflows (scope OWN); null for every workflow (scope ALL).</summary>
    public async Task<Insights> GetAsync(string? owner, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var processes = (await c.QueryAsync<ProcessRowDb>("""
            select p.key, p.name,
                   round((extract(epoch from (dep.first_at - ver.first_at)) / 3600.0)::numeric, 1)::float8 as config_hours,
                   dep.last_at as last_deployed_at
            from process p
            left join lateral (select min(v.created_at) as first_at from process_version v where v.process_id = p.id) ver on true
            left join lateral (select min(d.deployed_at) as first_at, max(d.deployed_at) as last_at
                               from deployment d join process_version v on v.id = d.version_id where v.process_id = p.id) dep on true
            where p.tenant_id = 'default' and (@owner::text is null or p.owner_id = @owner::text)
            order by p.updated_at desc
            """, new { owner })).ToList();

        var n = await c.QuerySingleAsync<Counts>("""
            with scoped as (select id from process where tenant_id = 'default' and (@owner::text is null or owner_id = @owner::text))
            select
              (select count(*) from process_version v
                 join lateral (select status from validation_report r where r.version_id = v.id order by r.id limit 1) first on true
                 where v.cause = 'GENERATE' and v.process_id in (select id from scoped) and first.status = 'PASSED')::int as passed,
              (select count(*) from process_version v
                 where v.cause = 'GENERATE' and v.process_id in (select id from scoped)
                   and exists (select 1 from validation_report r where r.version_id = v.id))::int as total,
              (select count(*) from deployment d join process_version v on v.id = d.version_id
                 where v.process_id in (select id from scoped) and d.deployed_at > now() - interval '30 days')::int as deployments,
              (select count(*) from approval_request a join process_version v on v.id = a.version_id
                 where v.process_id in (select id from scoped) and a.status = 'RETURNED'
                   and a.decided_at > now() - interval '30 days')::int as rejections
            """, new { owner });

        return new Insights(
            owner is null ? "ALL" : "OWN",
            new ConfigTime(Median(processes.Where(p => p.ConfigHours is not null).Select(p => p.ConfigHours!.Value)), TargetHours),
            new FirstPass(n.Passed, n.Total),
            n.Deployments,
            n.Rejections,
            processes.Select(p => new ProcessInsight(p.Key, p.Name, p.ConfigHours, p.LastDeployedAt)).ToList(),
            await AuditFeed.ReadAsync(c, owner, 8));
    }

    internal static double? Median(IEnumerable<double> values)
    {
        var v = values.Order().ToArray();
        if (v.Length == 0) return null;
        var m = v.Length % 2 == 1 ? v[v.Length / 2] : (v[v.Length / 2 - 1] + v[v.Length / 2]) / 2;
        return Math.Round(m, 1);
    }
}
