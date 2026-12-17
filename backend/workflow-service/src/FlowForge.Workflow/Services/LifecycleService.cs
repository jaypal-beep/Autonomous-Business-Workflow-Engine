using Dapper;
using FlowForge.Workflow.Api;
using FlowForge.Workflow.Data;
using FlowForge.Workflow.Engine;
using FlowForge.Workflow.Model;
using Npgsql;

namespace FlowForge.Workflow.Services;

/// <summary>
/// Checked → Tested → Pending approval → Approved → Live (FR-006..FR-008). Each step only works from the state
/// before it, the maker can never approve their own submission, and every step is written to the audit log.
/// </summary>
public sealed class LifecycleService(NpgsqlDataSource db, TimeProvider clock)
{
    private sealed class Latest
    {
        public long ProcessId { get; set; }
        public long VersionId { get; set; }
        public int Number { get; set; }
        public string Status { get; set; } = "";
        public string Pm { get; set; } = "";
        public string? BpmnXml { get; set; }
    }

    private sealed class ApprovalRow
    {
        public string Status { get; set; } = "";
        public string MakerId { get; set; } = "";
        public long VersionId { get; set; }
        public long ProcessId { get; set; }
        public string Key { get; set; } = "";
    }

    public async Task<SimulationResult> TestAsync(string key, string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var v = await LatestAsync(c, tx, key);
        if (v.BpmnXml is null)
            throw new ConflictException("Fix the problems in Checks first. A workflow with errors can't be tested.");
        if (v.Status is not ("CHECKED" or "TESTED" or "RETURNED"))
            throw new ConflictException($"Version {v.Number} is {Label(v.Status)}. Only checked versions can be tested.");
        var r = Simulator.Run(Json.Read<ProcessModel>(v.Pm), user, clock.GetUtcNow());
        await c.ExecuteAsync("""
            insert into simulation_run (version_id, status, summary, cases) values (@VersionId, @Status, @summary::jsonb, @cases::jsonb)
            """, new { v.VersionId, r.Status, summary = Json.Write(r), cases = Json.Write(r.Cases) }, tx);
        await SetStatusAsync(c, tx, v, r.Status == "PASSED" ? "TESTED" : "CHECKED");
        await Audit.WriteAsync(c, tx, user, "TEST", "PROCESS", key, v.VersionId, new { r.Status, cases = r.Cases.Count });
        await tx.CommitAsync(ct);
        return r;
    }

    public async Task SubmitAsync(string key, string? comment, string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var v = await LatestAsync(c, tx, key);
        if (v.Status != "TESTED")
            throw new ConflictException($"Run a test that passes before sending version {v.Number} for approval.");
        await c.ExecuteAsync("insert into approval_request (version_id, maker_id, maker_comment) values (@VersionId, @user, @comment)",
            new { v.VersionId, user, comment }, tx);
        await c.ExecuteAsync("update process_version set frozen = true where id = @VersionId", new { v.VersionId }, tx);
        await SetStatusAsync(c, tx, v, "PENDING_APPROVAL");
        await Audit.WriteAsync(c, tx, user, "SUBMIT", "PROCESS", key, v.VersionId, new { comment = comment ?? "" });
        await tx.CommitAsync(ct);
    }

    public async Task DecideAsync(long approvalId, bool approve, string? comment, string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var a = await c.QuerySingleOrDefaultAsync<ApprovalRow>("""
            select r.status, r.maker_id, r.version_id, p.id as process_id, p.key from approval_request r
            join process_version v on v.id = r.version_id join process p on p.id = v.process_id
            where r.id = @approvalId for update of r
            """, new { approvalId }, tx) ?? throw new NotFoundException("This approval request does not exist.");
        if (a.Status != "PENDING") throw new ConflictException("This request was already decided.");
        if (a.MakerId == user) throw new ForbiddenException("You sent this version for approval, so someone else must decide on it.");
        if (!approve && string.IsNullOrWhiteSpace(comment)) throw new BadRequestException("Say what needs to change, so the owner can fix it.");

        var status = approve ? "APPROVED" : "RETURNED";
        await c.ExecuteAsync("""
            update approval_request set status = @status, checker_id = @user, checker_comment = @comment, decided_at = now() where id = @approvalId
            """, new { status, user, comment, approvalId }, tx);
        await c.ExecuteAsync("update process_version set frozen = @approve, status = @status where id = @VersionId",
            new { approve, status, a.VersionId }, tx);
        await c.ExecuteAsync("update process set status = @status, updated_at = now() where id = @ProcessId", new { status, a.ProcessId }, tx);
        await Audit.WriteAsync(c, tx, user, approve ? "APPROVE" : "RETURN", "PROCESS", a.Key, a.VersionId, new { comment = comment ?? "" });
        await tx.CommitAsync(ct);
    }

    public async Task<LiveInfo> GoLiveAsync(string key, string user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var v = await LatestAsync(c, tx, key);
        if (v.Status != "APPROVED")
            throw new ConflictException($"Only an approved version can go live. Version {v.Number} is {Label(v.Status)}.");
        // The previous live version stops taking new applications; ones already running finish on it.
        await c.ExecuteAsync("""
            update process_version set status = 'REPLACED' where id in (
              select d.version_id from deployment d join process_version v on v.id = d.version_id
              where v.process_id = @ProcessId and d.status = 'LIVE')
            """, new { v.ProcessId }, tx);
        await c.ExecuteAsync("""
            update deployment set status = 'REPLACED' where status = 'LIVE'
            and version_id in (select id from process_version where process_id = @ProcessId)
            """, new { v.ProcessId }, tx);
        await c.ExecuteAsync("insert into deployment (version_id, deployed_by) values (@VersionId, @user)", new { v.VersionId, user }, tx);
        await SetStatusAsync(c, tx, v, "LIVE");
        await Audit.WriteAsync(c, tx, user, "GO_LIVE", "PROCESS", key, v.VersionId, new { version = v.Number });
        await tx.CommitAsync(ct);
        return new LiveInfo(key, v.Number, user);
    }

    public async Task<List<ApprovalItem>> PendingAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<ApprovalItem>("""
            select r.id, p.key as processkey, p.name as processname, v.number as version, r.maker_id as maker,
                   r.maker_comment as makercomment, r.submitted_at as submittedat,
                   (select s.status from simulation_run s where s.version_id = v.id order by s.id desc limit 1) as teststatus
            from approval_request r join process_version v on v.id = r.version_id join process p on p.id = v.process_id
            where r.status = 'PENDING' and p.tenant_id = 'default' order by r.submitted_at
            """)).ToList();
    }

    private static async Task<Latest> LatestAsync(NpgsqlConnection c, NpgsqlTransaction tx, string key) =>
        await c.QuerySingleOrDefaultAsync<Latest>("""
            select p.id as process_id, v.id as version_id, v.number, v.status, v.pm_json::text as pm, v.bpmn_xml
            from process p join process_version v on v.process_id = p.id
            where p.tenant_id = 'default' and p.key = @key order by v.number desc limit 1
            for update of p
            """, new { key }, tx) ?? throw new NotFoundException($"Workflow \"{key}\" does not exist.");

    private static async Task SetStatusAsync(NpgsqlConnection c, NpgsqlTransaction tx, Latest v, string status)
    {
        await c.ExecuteAsync("update process_version set status = @status where id = @VersionId", new { status, v.VersionId }, tx);
        await c.ExecuteAsync("update process set status = @status, updated_at = now() where id = @ProcessId", new { status, v.ProcessId }, tx);
    }

    private static string Label(string status) => status.ToLowerInvariant().Replace('_', ' ');
}
