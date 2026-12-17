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

    /// <summary>Takes a team task so it is assigned to this officer (FR-010.2). Claiming your own task again is fine.</summary>
    public async Task<TaskItem> ClaimAsync(Guid taskId, string user, IReadOnlyList<string> groups, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var claimed = await c.ExecuteAsync("""
            update app_task set assignee = @user
            where id = @taskId and status = 'OPEN' and assignee is null and candidate_group = any(@groups)
            """, new { user, taskId, groups = groups.ToArray() }, tx);
        var t = await c.QuerySingleOrDefaultAsync<TaskRow>(TaskSelect + " where t.id = @taskId", new { taskId }, tx);
        if (claimed == 0)
        {
            if (t is { Status: "OPEN" } && t.Assignee == user) return Item(t);
            if (t is { Status: "OPEN", Assignee: not null } && t.CandidateGroup is { } g && groups.Contains(g))
            {
                var name = await c.QuerySingleOrDefaultAsync<string?>(
                    "select name from app_user where tenant_id = 'default' and username = @u", new { u = t.Assignee }, tx) ?? t.Assignee;
                throw new ConflictException($"Already claimed by {name}.");
            }
            throw new NotFoundException("This task is already done or is not for your team.");
        }
        await Audit.WriteAsync(c, tx, user, "CLAIM_TASK", "APPLICATION", t!.Reference, t.VersionId, new { step = t.StepId });
        await tx.CommitAsync(ct);
        return Item(t);
    }

    private sealed class TrackTask
    {
        public string StepId { get; set; } = "";
        public string Name { get; set; } = "";
        public string? Role { get; set; }
        public string Status { get; set; } = "";
        public DateTime CreatedAt { get; set; }
        public DateTime? CompletedAt { get; set; }
        public string? By { get; set; }
    }

    private sealed class HistoryRow
    {
        public DateTime At { get; set; }
        public string Who { get; set; } = "";
        public string Action { get; set; } = "";
        public string Details { get; set; } = "{}";
    }

    /// <summary>
    /// The tracker (FR-010.4): steps done, the step it is at now, the steps still ahead, and its history. Shown to the applicant,
    /// officers who have or had a task on it, admins and auditors; to anyone else it does not exist (404).
    /// </summary>
    public async Task<ApplicationDetail> TrackAsync(Guid id, string user, IReadOnlyList<string> groups, IReadOnlyList<string> roles,
                                                    CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var a = await c.QuerySingleOrDefaultAsync<AppRow>("""
            select a.id, a.reference, a.version_id, p.name as process_name, a.status, a.end_step_id, a.problem, a.started_at, a.ended_at
            from application a join process p on p.id = a.process_id
            where a.id = @id and p.tenant_id = 'default'
              and (a.started_by = @user or @everyone
                   or exists (select 1 from app_task t where t.application_id = a.id
                              and (t.assignee = @user or t.completed_by = @user
                                   or (t.status = 'OPEN' and t.assignee is null and t.candidate_group = any(@groups)))))
            """, new { id, user, groups = groups.ToArray(), everyone = roles.Contains(AppRoles.Admin) || roles.Contains("AUDITOR") })
            ?? throw new NotFoundException("That application was not found.");
        var pm = await ModelAsync(c, null, a.VersionId);
        var tasks = (await c.QueryAsync<TrackTask>("""
            select t.step_id, t.name, t.role, t.status, t.created_at, t.completed_at, coalesce(u.name, t.completed_by) as by
            from app_task t left join app_user u on u.tenant_id = 'default' and u.username = t.completed_by
            where t.application_id = @id order by coalesce(t.completed_at, t.created_at), t.created_at
            """, new { id })).ToList();

        TrackStep Step(string stepId, string fallback, string? role, string status, DateTime? at, string? by)
        {
            var s = pm.FindStep(stepId);
            return new TrackStep(stepId, s?.NameEn ?? fallback, s?.NameGu, s?.Role ?? role, status, at, by);
        }
        var steps = tasks.Where(t => t.Status == "DONE").Select(t => Step(t.StepId, t.Name, t.Role, "done", t.CompletedAt, t.By)).ToList();
        var open = tasks.Where(t => t.Status == "OPEN").ToList();
        steps.AddRange(open.Select(t => Step(t.StepId, t.Name, t.Role, "now", t.CreatedAt, null)));
        if (a.Status == "RUNNING")
            foreach (var next in Ahead(pm, open.Select(t => t.StepId), steps.Select(s => s.Id).ToHashSet()))
                steps.Add(Step(next.Id, next.NameEn, next.Role, "next", null, null));

        var history = (await c.QueryAsync<HistoryRow>("""
            select e.at, coalesce(u.name, e.actor_id) as who, e.action, e.details::text as details
            from audit_event e left join app_user u on u.tenant_id = e.tenant_id and u.username = e.actor_id
            where e.tenant_id = 'default' and e.entity = 'APPLICATION' and e.entity_id = @Reference order by e.at, e.id
            """, new { a.Reference })).Select(h => new HistoryLine(h.At, h.Who, HistoryText(pm, h))).ToList();

        return new ApplicationDetail(a.Id, a.Reference, a.ProcessName, a.StartedAt, a.Status == "FINISHED", a.EndedAt, steps, history);
    }

    /// <summary>People's steps still ahead of the open ones, nearest first: at a decision, the route without a rule (or the first).</summary>
    internal static List<Step> Ahead(ProcessModel pm, IEnumerable<string> from, HashSet<string> listed, int max = 6)
    {
        var outs = pm.FlowList.GroupBy(f => f.Source).ToDictionary(g => g.Key, g => g.ToList());
        var ahead = new List<Step>();
        var seen = new HashSet<string>(from);
        var todo = new Queue<string>(from);
        while (todo.Count > 0 && ahead.Count < max)
        {
            var id = todo.Dequeue();
            var flows = outs.GetValueOrDefault(id) ?? [];
            if (pm.FindStep(id)?.Type == StepType.Decision && flows.Count > 0)
                flows = [flows.FirstOrDefault(f => string.IsNullOrWhiteSpace(f.Condition)) ?? flows[0]];
            foreach (var f in flows)
            {
                if (!seen.Add(f.Target) || pm.FindStep(f.Target) is not { } s) continue;
                if (s.Type == StepType.UserTask && !listed.Contains(s.Id) && ahead.Count < max) ahead.Add(s);
                if (s.Type != StepType.End) todo.Enqueue(s.Id);
            }
        }
        return ahead;
    }

    private static string HistoryText(ProcessModel pm, HistoryRow h)
    {
        string StepName()
        {
            using var d = JsonDocument.Parse(h.Details);
            var id = d.RootElement.ValueKind == JsonValueKind.Object && d.RootElement.TryGetProperty("step", out var s) ? s.GetString() : null;
            return id is null ? "a step" : pm.FindStep(id)?.NameEn ?? id;
        }
        return h.Action switch
        {
            "START" => "Applied",
            "COMPLETE_TASK" => $"Completed {StepName()}",
            "CLAIM_TASK" => $"Picked up {StepName()}",
            _ => h.Action.Replace('_', ' ').ToLowerInvariant(),
        };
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
            // Time limits count working days of the admin's SLA calendar (FR-015): no Sundays or public holidays by default.
            DateTime? due = step.SlaDays > 0
                ? (await Settings.CalendarAsync(c, tx)).AddWorkingDays(clock.GetUtcNow().UtcDateTime, step.SlaDays.Value)
                : null;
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
