using System.Security.Cryptography;
using System.Text;
using Dapper;
using FlowForge.Api.Ai;
using FlowForge.Api.Common;
using FlowForge.Api.Data;
using FlowForge.Api.Engine;
using FlowForge.Api.Model;
using Npgsql;

namespace FlowForge.Api.Services;

/// <summary>Versions of a workflow: generate (FR-001..004), refine by chat and undo (FR-005), reading them back.</summary>
public sealed class VersionService(NpgsqlDataSource db, AiClient ai)
{
    private sealed class VersionRowDb
    {
        public string Key { get; set; } = "";
        public string Name { get; set; } = "";
        public int Number { get; set; }
        public string Status { get; set; } = "";
        public string Pm { get; set; } = "";
        public string? BpmnXml { get; set; }
        public string? Issues { get; set; }
        public long VersionId { get; set; }
        public string? AuthorId { get; set; }
        public DateTime CreatedAt { get; set; }
        public string? ParentPm { get; set; }
    }

    private sealed class ParentRow
    {
        public long Id { get; set; }
        public string Pm { get; set; } = "";
        public int Number { get; set; }
    }

    private sealed class PmStatus
    {
        public string Pm { get; set; } = "";
        public string Status { get; set; } = "";
    }

    private sealed record Saved(long ProcessId, long VersionId, int Number, string Status, ProcessModel Model, string? Xml,
                                List<Issue> Issues, List<ModelDiff.Change> Changes);

    public async Task<VersionView> GenerateAsync(string description, string language, string user, CancellationToken ct)
    {
        var started = DateTime.UtcNow;
        await using var c = await db.OpenConnectionAsync(ct);
        var prefs = await AiPrefsAsync(c, language);
        var roles = await KnownRolesAsync(c);
        var result = await LoggedAsync(c, "GENERATE", prefs, () => ai.GenerateAsync(description, language, roles, prefs, ct));
        await using var tx = await c.BeginTransactionAsync(ct);
        var saved = await SaveAsync(c, tx, result.Model, "GENERATE", user);
        await TurnAsync(c, tx, saved, "USER", description, language, (int)(DateTime.UtcNow - started).TotalMilliseconds);
        await tx.CommitAsync(ct);
        return await ViewAsync(c, saved, result.Source, result.Notes);
    }

    public async Task<VersionView> RefineAsync(string key, string message, string language, string user, CancellationToken ct)
    {
        var started = DateTime.UtcNow;
        await using var c = await db.OpenConnectionAsync(ct);
        var current = await EditableModelAsync(c, key);
        var prefs = await AiPrefsAsync(c, language);
        var roles = await KnownRolesAsync(c);
        var result = await LoggedAsync(c, "REFINE", prefs, () => ai.RefineAsync(message, language, roles, current, prefs, ct));
        // The workflow keeps its identity whatever the AI returns.
        var pm = result.Model with { Key = key };
        await using var tx = await c.BeginTransactionAsync(ct);
        await EditableModelAsync(c, key, tx); // still editable after the AI call?
        var saved = await SaveAsync(c, tx, pm, "CHAT", user);
        await TurnAsync(c, tx, saved, "USER", message, language, null);
        await TurnAsync(c, tx, saved, "ASSISTANT", Summary(saved.Changes), language, (int)(DateTime.UtcNow - started).TotalMilliseconds);
        await tx.CommitAsync(ct);
        return await ViewAsync(c, saved, result.Source, result.Notes);
    }

    public async Task<VersionView> RestoreAsync(string key, int number, string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await EditableModelAsync(c, key, tx);
        var pmJson = await c.QuerySingleOrDefaultAsync<string?>("""
            select v.pm_json::text from process_version v join process p on p.id = v.process_id
            where p.tenant_id = 'default' and p.key = @key and v.number = @number
            """, new { key, number }, tx) ?? throw new NotFoundException($"Version {number} does not exist.");
        var saved = await SaveAsync(c, tx, Json.Read<ProcessModel>(pmJson), "UNDO", user);
        await TurnAsync(c, tx, saved, "ASSISTANT", $"Restored version {number} as version {saved.Number}.", "en", null);
        await tx.CommitAsync(ct);
        return await ViewAsync(c, saved, "saved", []);
    }

    /// <summary>Hand edits from the studio map, saved as a new version (cause MANUAL) and checked like any other change.</summary>
    public async Task<VersionView> SaveManualAsync(string key, ProcessModel? model, string user, CancellationToken ct)
    {
        if (model is null) throw new BadRequestException("Send the workflow to save.");
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await EditableModelAsync(c, key, tx); // 409 while waiting for approval (GR-03)
        var pm = model with { Key = key };   // the workflow keeps its identity
        ManualEdit.Check(pm, await KnownRolesAsync(c, tx));
        var saved = await SaveAsync(c, tx, pm, "MANUAL", user);
        await TurnAsync(c, tx, saved, "ASSISTANT", $"Edited by hand as version {saved.Number}.", "en", null);
        await tx.CommitAsync(ct);
        return await ViewAsync(c, saved, "saved", []);
    }

    /// <summary>A version by number, or the latest when number is null; null if the workflow does not exist.</summary>
    public async Task<VersionView?> GetAsync(string key, int? number, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var r = await c.QuerySingleOrDefaultAsync<VersionRowDb>("""
            select p.key, p.name, v.number, v.status, v.pm_json::text as pm, v.bpmn_xml, r.issues::text as issues,
                   v.id as version_id, v.author_id, v.created_at, pv.pm_json::text as parent_pm
            from process p join process_version v on v.process_id = p.id
            left join process_version pv on pv.id = v.parent_version_id
            left join lateral (select issues from validation_report where version_id = v.id order by id desc limit 1) r on true
            where p.tenant_id = 'default' and p.key = @key and (@number::int is null or v.number = @number::int)
            order by v.number desc limit 1
            """, new { key, number });
        if (r is null) return null;
        var pm = Json.Read<ProcessModel>(r.Pm);
        var parent = r.ParentPm is null ? null : Json.Read<ProcessModel>(r.ParentPm);
        return new VersionView(r.Key, r.Name, r.Number, r.Status, "saved", [],
            r.Issues is null ? [] : Json.Read<List<Issue>>(r.Issues), pm, r.BpmnXml, ModelDiff.Compare(parent, pm),
            await LiveVersionAsync(c, r.Key), await ApprovalAsync(c, r.VersionId), await TestRunAsync(c, r.VersionId),
            r.AuthorId, r.CreatedAt);
    }

    public async Task<List<VersionRow>> VersionsAsync(string key, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<VersionRow>("""
            select v.number, v.cause, v.status, v.author_id as author, v.created_at as createdat
            from process_version v join process p on p.id = v.process_id
            where p.tenant_id = 'default' and p.key = @key order by v.number desc
            """, new { key })).ToList();
    }

    public async Task<List<Turn>> ConversationAsync(string key, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<Turn>("""
            select t.role, t.text, v.number as version, t.created_at as at
            from conversation_turn t join process p on p.id = t.process_id
            left join process_version v on v.id = t.version_id
            where p.tenant_id = 'default' and p.key = @key order by t.id
            """, new { key })).ToList();
    }

    public async Task<List<ProcessRow>> ListAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<ProcessRow>("""
            select p.key, p.name, p.status, p.updated_at as updatedat,
                   (select max(v.number) from process_version v where v.process_id = p.id) as latestversion,
                   (select v.number from deployment d join process_version v on v.id = d.version_id
                     where v.process_id = p.id and d.status = 'LIVE' order by d.id desc limit 1) as liveversion,
                   coalesce(u.name, p.owner_id) as owner,
                   (select max(d.deployed_at) from deployment d join process_version v on v.id = d.version_id
                     where v.process_id = p.id) as lastdeployedat
            from process p left join app_user u on u.tenant_id = p.tenant_id and u.username = p.owner_id
            where p.tenant_id = 'default' order by p.updated_at desc
            """)).ToList();
    }

    // ---------------------------------------------------------------------------------------------

    /// <summary>Times an AI call and records it in ai_call (for the admin's usage panel). The sample model is not an AI call.</summary>
    private static async Task<AiClient.GenerateResult> LoggedAsync(NpgsqlConnection c, string kind, AiPrefs prefs, Func<Task<AiClient.GenerateResult>> call)
    {
        var started = System.Diagnostics.Stopwatch.StartNew();
        try
        {
            var result = await call();
            if (result.Source == "llm") await LogCallAsync(c, kind, prefs.Model, true, started.ElapsedMilliseconds, result.Tokens);
            return result;
        }
        catch (AiUnavailableException)
        {
            await LogCallAsync(c, kind, prefs.Model, false, started.ElapsedMilliseconds, null);
            throw;
        }
    }

    private static Task LogCallAsync(NpgsqlConnection c, string kind, string model, bool ok, long ms, int? tokens) =>
        c.ExecuteAsync("insert into ai_call (kind, model, ok, latency_ms, tokens) values (@kind, @model, @ok, @ms, @tokens)",
            new { kind, model, ok, ms = (int)Math.Min(ms, int.MaxValue), tokens });

    /// <summary>The admin's AI settings; Gujarati text is refused when the admin turned it off.</summary>
    private static async Task<AiPrefs> AiPrefsAsync(NpgsqlConnection c, string language)
    {
        var prefs = await Settings.AiAsync(c);
        if (language == "gu" && !prefs.Gujarati)
            throw new BadRequestException("Gujarati descriptions are turned off by the admin. Please write in English.");
        return prefs;
    }

    private async Task<Saved> SaveAsync(NpgsqlConnection c, NpgsqlTransaction tx, ProcessModel pm, string cause, string user)
    {
        var issues = await Checks.RunAsync(c, tx, pm);
        var ok = !ModelValidator.HasErrors(issues);
        var xml = ok ? BpmnGenerator.Generate(pm) : null;
        var pmJson = Json.Write(pm);
        var status = ok ? "CHECKED" : "DRAFT";

        var processId = await c.QuerySingleOrDefaultAsync<long?>(
            "select id from process where tenant_id = 'default' and key = @Key for update", new { pm.Key }, tx);
        if (processId is null)
            processId = await c.QuerySingleAsync<long>(
                "insert into process (key, name, owner_id, status) values (@Key, @NameEn, @user, @status) returning id",
                new { pm.Key, pm.NameEn, user, status }, tx);
        else
            await c.ExecuteAsync("update process set name = @NameEn, status = @status, updated_at = now() where id = @processId",
                new { pm.NameEn, status, processId }, tx);

        var parent = await c.QuerySingleOrDefaultAsync<ParentRow>(
            "select id, pm_json::text as pm, number from process_version where process_id = @processId order by number desc limit 1",
            new { processId }, tx);
        var number = (parent?.Number ?? 0) + 1;
        var versionId = await c.QuerySingleAsync<long>("""
            insert into process_version (process_id, number, pm_json, bpmn_xml, cause, parent_version_id, author_id, content_hash, status)
            values (@processId, @number, @pmJson::jsonb, @xml, @cause, @parentId, @user, @hash, @status) returning id
            """, new { processId, number, pmJson, xml, cause, parentId = parent?.Id, user, hash = Sha256(pmJson), status }, tx);
        await c.ExecuteAsync("insert into validation_report (version_id, status, issues) values (@versionId, @s, @issues::jsonb)",
            new { versionId, s = ok ? "PASSED" : "FAILED", issues = Json.Write(issues) }, tx);
        var changes = parent is null ? [] : ModelDiff.Compare(Json.Read<ProcessModel>(parent.Pm), pm);
        await Audit.WriteAsync(c, tx, user, cause, "PROCESS", pm.Key, versionId, new { issues = issues.Count, changes = changes.Count });
        return new Saved(processId.Value, versionId, number, status, pm, xml, issues, changes);
    }

    /// <summary>The latest model, if it may be changed (not while waiting for approval).</summary>
    private static async Task<ProcessModel> EditableModelAsync(NpgsqlConnection c, string key, NpgsqlTransaction? tx = null)
    {
        var row = await c.QuerySingleOrDefaultAsync<PmStatus>("""
            select v.pm_json::text as pm, v.status from process_version v join process p on p.id = v.process_id
            where p.tenant_id = 'default' and p.key = @key order by v.number desc limit 1
            """, new { key }, tx) ?? throw new NotFoundException($"Workflow \"{key}\" does not exist.");
        if (row.Status == "PENDING_APPROVAL")
            throw new ConflictException("This version is waiting for approval, so it can't be changed. "
                                        + "Wait for the decision, or ask the approver to return it.");
        return Json.Read<ProcessModel>(row.Pm);
    }

    private async Task<VersionView> ViewAsync(NpgsqlConnection c, Saved s, string source, IReadOnlyList<string>? notes) =>
        new(s.Model.Key, s.Model.NameEn, s.Number, s.Status, source, notes ?? [], s.Issues, s.Model, s.Xml, s.Changes,
            await LiveVersionAsync(c, s.Model.Key), null, null, null, null);

    private static Task TurnAsync(NpgsqlConnection c, NpgsqlTransaction tx, Saved s, string role, string text, string language, int? latencyMs) =>
        c.ExecuteAsync("""
            insert into conversation_turn (process_id, version_id, role, text, language, latency_ms)
            values (@ProcessId, @VersionId, @role, @text, @language, @latencyMs)
            """, new { s.ProcessId, s.VersionId, role, text, language, latencyMs }, tx);

    internal static string Summary(IReadOnlyList<ModelDiff.Change> changes)
    {
        if (changes.Count == 0) return "No changes were needed.";
        var b = new StringBuilder("Done. ");
        foreach (var ch in changes.Take(6)) b.Append(ch.Text).Append(". ");
        if (changes.Count > 6) b.Append($"And {changes.Count - 6} more.");
        return b.ToString().Trim();
    }

    private static Task<int?> LiveVersionAsync(NpgsqlConnection c, string key) =>
        c.QuerySingleOrDefaultAsync<int?>("""
            select v.number from deployment d join process_version v on v.id = d.version_id join process p on p.id = v.process_id
            where p.tenant_id = 'default' and p.key = @key and d.status = 'LIVE' order by d.id desc limit 1
            """, new { key });

    private static Task<ApprovalView?> ApprovalAsync(NpgsqlConnection c, long versionId) =>
        c.QuerySingleOrDefaultAsync<ApprovalView?>("""
            select id, status, maker_id as maker, checker_id as checker, maker_comment as makercomment,
                   checker_comment as checkercomment, submitted_at as submittedat, decided_at as decidedat
            from approval_request where version_id = @versionId order by id desc limit 1
            """, new { versionId });

    private static async Task<SimulationResult?> TestRunAsync(NpgsqlConnection c, long versionId)
    {
        var s = await c.QuerySingleOrDefaultAsync<string?>(
            "select summary::text from simulation_run where version_id = @versionId order by id desc limit 1", new { versionId });
        return s is null ? null : Json.Read<SimulationResult>(s);
    }

    internal static async Task<List<string>> KnownRolesAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null) =>
        (await c.QueryAsync<string>("select code from role_catalogue where tenant_id = 'default' and active", transaction: tx)).ToList();

    private static string Sha256(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s))).ToLowerInvariant();
}

/// <summary>Append-only audit trail (FR-011).</summary>
public static class Audit
{
    public static Task WriteAsync(NpgsqlConnection c, NpgsqlTransaction? tx, string actor, string action, string entity, string? entityId,
                                  long? versionId, object details) =>
        c.ExecuteAsync("""
            insert into audit_event (actor_id, action, entity, entity_id, version_id, details, ip)
            values (@actor, @action, @entity, @entityId, @versionId, @details::jsonb, @ip)
            """, new { actor, action, entity, entityId, versionId, details = Json.Write(details), ip = ClientAddress.Value }, tx);
}
