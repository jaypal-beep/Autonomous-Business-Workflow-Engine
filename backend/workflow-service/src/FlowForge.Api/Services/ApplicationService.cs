using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using Dapper;
using FlowForge.Api.Common;
using FlowForge.Api.Data;
using FlowForge.Api.Engine;
using FlowForge.Api.Model;
using Npgsql;

namespace FlowForge.Api.Services;

/// <summary>
/// Live services (FR-009, FR-010): start an application, work the task inbox, follow your applications.
/// Each application runs on the version that was live when it started.
/// </summary>
public sealed class ApplicationService(NpgsqlDataSource db, TimeProvider clock)
{
    /// <summary>Version id → model. Versions never change once saved, so this is safe to keep.</summary>
    private static readonly ConcurrentDictionary<long, ProcessModel> Models = new();

    private sealed class LiveRow
    {
        public long ProcessId { get; set; }
        public long VersionId { get; set; }
        public string Name { get; set; } = "";
    }

    private sealed class TaskRow
    {
        public Guid Id { get; set; }
        public Guid ApplicationId { get; set; }
        public string StepId { get; set; } = "";
        public string Name { get; set; } = "";
        public string? Role { get; set; }
        public string? Assignee { get; set; }
        public string? CandidateGroup { get; set; }
        public string Status { get; set; } = "";
        public DateTime CreatedAt { get; set; }
        public DateTime? DueAt { get; set; }
        public string Reference { get; set; } = "";
        public long VersionId { get; set; }
        public string ProcessKey { get; set; } = "";
        public string ProcessName { get; set; } = "";
        public string StartedBy { get; set; } = "";
        public string Variables { get; set; } = "{}";
    }

    private sealed class AppRow
    {
        public Guid Id { get; set; }
        public string Reference { get; set; } = "";
        public long VersionId { get; set; }
        public string ProcessName { get; set; } = "";
        public string Status { get; set; } = "";
        public string? EndStepId { get; set; }
        public string? Problem { get; set; }
        public DateTime StartedAt { get; set; }
        public DateTime? EndedAt { get; set; }
    }

    private const string TaskSelect = """
        select t.id, t.application_id, t.step_id, t.name, t.role, t.assignee, t.candidate_group, t.status, t.created_at, t.due_at,
               a.reference, a.version_id, p.key as process_key, p.name as process_name, a.started_by, a.variables::text as variables
        from app_task t join application a on a.id = t.application_id join process p on p.id = a.process_id

        """; // the blank line keeps a line break at the end, so "+ where ..." can follow

    public async Task<List<LiveService>> LiveServicesAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<LiveService>("""
            select p.key, p.name, v.pm_json->>'name_gu' as namegu, v.number as version
            from deployment d join process_version v on v.id = d.version_id join process p on p.id = v.process_id
            where d.status = 'LIVE' and p.tenant_id = 'default' order by p.name
            """)).ToList();
    }

    public async Task<Started> StartAsync(string key, string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var live = await c.QuerySingleOrDefaultAsync<LiveRow>("""
            select p.id as process_id, v.id as version_id, p.name
            from deployment d join process_version v on v.id = d.version_id join process p on p.id = v.process_id
            where d.status = 'LIVE' and p.tenant_id = 'default' and p.key = @key
            """, new { key }, tx) ?? throw new NotFoundException("This service is not live.");
        var pm = await ModelAsync(c, tx, live.VersionId);
        var seq = await c.QuerySingleAsync<long>("select nextval('application_ref_seq')", transaction: tx);
        var reference = $"{Initials(live.Name)}-{clock.GetUtcNow().Year}-{seq:D5}";
        var id = await c.QuerySingleAsync<Guid>("""
            insert into application (process_id, version_id, reference, started_by) values (@ProcessId, @VersionId, @reference, @user) returning id
            """, new { live.ProcessId, live.VersionId, reference, user }, tx);
        var vars = new Dictionary<string, object?>();
        await ApplyAsync(c, tx, id, pm, user, vars, Executor.Start(pm, vars));
        await Audit.WriteAsync(c, tx, user, "START", "APPLICATION", reference, live.VersionId, new { process = key });
        await tx.CommitAsync(ct);
        return new Started(id, reference);
    }

    public async Task<List<TaskItem>> InboxAsync(string user, IReadOnlyList<string> groups, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var rows = await c.QueryAsync<TaskRow>(TaskSelect + """
            where t.status = 'OPEN' and (t.assignee = @user or (t.assignee is null and t.candidate_group = any(@groups)))
            order by t.created_at desc limit 200
            """, new { user, groups = groups.ToArray() });
        return rows.Select(Item).ToList();
    }

    public async Task<TaskDetail> DetailAsync(Guid taskId, string user, IReadOnlyList<string> groups, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var t = await AllowedAsync(c, null, taskId, user, groups, lockRow: false);
        var pm = await ModelAsync(c, null, t.VersionId);
        var vars = Json.ReadVariables(t.Variables);
        var labels = new Dictionary<string, string>();
        foreach (var s in pm.StepList)
            foreach (var f in FormResolver.FieldsFor(pm, s.Id))
                labels.TryAdd(f.Key, f.LabelEn);
        var data = labels.Where(kv => vars.ContainsKey(kv.Key)).Select(kv => new DataItem(kv.Key, kv.Value, vars[kv.Key])).ToList();
        return new TaskDetail(Item(t), FormResolver.FieldsFor(pm, t.StepId), data);
    }

    public async Task CompleteAsync(Guid taskId, IReadOnlyDictionary<string, JsonElement>? values, string user, IReadOnlyList<string> groups,
                                    CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var t = await AllowedAsync(c, tx, taskId, user, groups, lockRow: true);
        var pm = await ModelAsync(c, tx, t.VersionId);
        var entered = new Dictionary<string, object?>();
        foreach (var f in FormResolver.FieldsFor(pm, t.StepId))
        {
            object? raw = values is not null && values.TryGetValue(f.Key, out var el) ? Json.Plain(el) : null;
            var v = Coerce(f, raw);
            if (v is null && f.Required) throw new BadRequestException($"\"{f.LabelEn}\" is required.");
            if (v is not null) entered[f.Key] = v;
        }
        var vars = Json.ReadVariables(t.Variables);
        foreach (var (k, v) in entered) vars[k] = v;

        await c.ExecuteAsync("""
            update app_task set status = 'DONE', completed_by = @user, completed_at = now(), form_values = @values::jsonb where id = @Id
            """, new { user, values = Json.Write(entered), t.Id }, tx);
        await ApplyAsync(c, tx, t.ApplicationId, pm, t.StartedBy, vars, Executor.From(pm, t.StepId, vars));
        await Audit.WriteAsync(c, tx, user, "COMPLETE_TASK", "APPLICATION", t.Reference, t.VersionId,
            new { step = t.StepId, fields = entered.Keys });
        await tx.CommitAsync(ct);
    }

    public async Task<List<ApplicationItem>> MineAsync(string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var apps = (await c.QueryAsync<AppRow>("""
            select a.id, a.reference, a.version_id, p.name as process_name, a.status, a.end_step_id, a.problem, a.started_at, a.ended_at
            from application a join process p on p.id = a.process_id
            where a.started_by = @user order by a.started_at desc limit 100
            """, new { user })).ToList();
        var list = new List<ApplicationItem>();
        foreach (var a in apps)
        {
            var pm = await ModelAsync(c, null, a.VersionId);
            string where;
            if (a.Status == "FINISHED") where = pm.FindStep(a.EndStepId ?? "")?.NameEn ?? "Finished";
            else if (a.Status == "STOPPED") where = "Stopped: " + a.Problem;
            else
            {
                var open = await c.QueryAsync<TaskRow>("select step_id, role from app_task where application_id = @Id and status = 'OPEN'", new { a.Id });
                where = string.Join(", ", open.Select(o => (pm.FindStep(o.StepId)?.NameEn ?? o.StepId)
                    + (o.Role == Roles.Applicant ? " (waiting for you)" : $" ({Roles.Label(o.Role).ToLowerInvariant()})")));
                if (where.Length == 0) where = "Processing";
            }
            list.Add(new ApplicationItem(a.Id, a.Reference, a.ProcessName, a.StartedAt, a.Status == "FINISHED", where, a.EndedAt));
        }
        return list;
    }

    // ---------------------------------------------------------------------------------------------

    /// <summary>Stores what the executor decided: the next task, the end, or a stop with its reason.</summary>
    private async Task ApplyAsync(NpgsqlConnection c, NpgsqlTransaction tx, Guid applicationId, ProcessModel pm, string startedBy,
                                  Dictionary<string, object?> vars, Executor.Outcome outcome)
    {
        await c.ExecuteAsync("update application set variables = @vars::jsonb where id = @applicationId",
            new { vars = Json.Write(vars), applicationId }, tx);
        if (outcome.WaitingAt is { } step)
        {
            var applicant = step.Role == Roles.Applicant;
            DateTime? due = step.SlaDays > 0 ? clock.GetUtcNow().UtcDateTime.AddDays(step.SlaDays.Value) : null;
            await c.ExecuteAsync("""
                insert into app_task (application_id, step_id, name, role, assignee, candidate_group, due_at)
                values (@applicationId, @Id, @NameEn, @Role, @assignee, @group, @due)
                """, new { applicationId, step.Id, step.NameEn, step.Role, assignee = applicant ? startedBy : null,
                           group = applicant ? null : step.Role, due }, tx);
        }
        else if (outcome.EndedAt is { } end)
        {
            await c.ExecuteAsync("update application set status = 'FINISHED', end_step_id = @Id, ended_at = now() where id = @applicationId",
                new { end.Id, applicationId }, tx);
        }
        else
        {
            await c.ExecuteAsync("update application set status = 'STOPPED', problem = @Problem, ended_at = now() where id = @applicationId",
                new { outcome.Problem, applicationId }, tx);
        }
    }

    private static async Task<TaskRow> AllowedAsync(NpgsqlConnection c, NpgsqlTransaction? tx, Guid taskId, string user,
                                                   IReadOnlyList<string> groups, bool lockRow)
    {
        var t = await c.QuerySingleOrDefaultAsync<TaskRow>(TaskSelect + " where t.id = @taskId and t.status = 'OPEN'" + (lockRow ? " for update of t" : ""),
            new { taskId }, tx) ?? throw new NotFoundException("This task is already done or does not exist.");
        if (t.Assignee is not null)
            return t.Assignee == user ? t : throw new ForbiddenException("This task is assigned to someone else.");
        if (t.CandidateGroup is null || !groups.Contains(t.CandidateGroup))
            throw new ForbiddenException("This task is for another team.");
        return t;
    }

    private TaskItem Item(TaskRow t) =>
        new(t.Id, t.StepId, t.Name, t.Role, t.ProcessKey, t.ProcessName, t.Reference, t.CreatedAt, t.DueAt,
            t.DueAt is { } d && d < clock.GetUtcNow().UtcDateTime, t.Assignee);

    private static async Task<ProcessModel> ModelAsync(NpgsqlConnection c, NpgsqlTransaction? tx, long versionId)
    {
        if (Models.TryGetValue(versionId, out var pm)) return pm;
        var json = await c.QuerySingleAsync<string>("select pm_json::text from process_version where id = @versionId", new { versionId }, tx);
        return Models[versionId] = Json.Read<ProcessModel>(json);
    }

    /// <summary>Form value → variable of the field's type; null when empty.</summary>
    internal static object? Coerce(FormField f, object? raw)
    {
        if (raw is null || raw is string { Length: 0 } || raw is string s0 && string.IsNullOrWhiteSpace(s0)) return null;
        var type = f.Type ?? "text";
        var text = Convert.ToString(raw, CultureInfo.InvariantCulture)!.Trim();
        switch (type)
        {
            case "number":
                if (Values.TryNumber(raw is string ? text : raw, out var n)) return Values.Normalise(n);
                break;
            case "boolean":
                if (raw is bool b) return b;
                if (text.Equals("true", StringComparison.OrdinalIgnoreCase) || text.Equals("yes", StringComparison.OrdinalIgnoreCase)) return true;
                if (text.Equals("false", StringComparison.OrdinalIgnoreCase) || text.Equals("no", StringComparison.OrdinalIgnoreCase)) return false;
                break;
            case "date":
                if (DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
                    return d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                break;
            default:
                if (text.Length <= 2000) return Convert.ToString(raw, CultureInfo.InvariantCulture);
                break;
        }
        throw new BadRequestException($"\"{f.LabelEn}\" is not a valid {type}.");
    }

    private static string Initials(string name)
    {
        var letters = name.Split(new[] { ' ', '-', '_', '&', '/' }, StringSplitOptions.RemoveEmptyEntries)
            .Where(w => char.IsAsciiLetter(w[0])).Select(w => char.ToUpperInvariant(w[0])).Take(3).ToArray();
        return letters.Length == 0 ? "APP" : new string(letters);
    }
}
