using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dapper;
using FlowForge.Api.Common;
using Npgsql;

namespace FlowForge.Api.Services;

public sealed record AdminStats(int ActiveUsers, int Departments, int LiveWorkflows, int? WithinSla);
public sealed record AdminUserView(string Id, string Name, string? Email, string[] Roles, string? Department, DateTime? LastActive, bool Active);
public sealed record RoleView(string Code, string Name, int Users, string[] Permissions);
public sealed record DepartmentView(string Id, string Name, string? NameGu, string? Head, int Officers, int LiveServices, int? SlaMet);
public sealed record AiSettingsView(string Provider, string Model, bool KeyConfigured, bool Gujarati, bool AutoFix, int MaxSteps);

/// <summary>Master admin: people and access, departments, policies, AI settings and the audit log. Every change is audited.</summary>
public sealed partial class AdminService(NpgsqlDataSource db, IHttpClientFactory http)
{
    /// <summary>Realm roles, what each may do (as enforced by the controllers), in the order the screen lists them.</summary>
    private static readonly (string Code, string Name, string[] Permissions)[] RealmRoles =
    [
        ("ADMIN", "Master admin", ["Manage users", "Set policies", "AI settings", "Read audit log"]),
        ("PROCESS_OWNER", "Process owner", ["Draft workflows", "Change by chat", "Run tests", "Send for approval", "Make live"]),
        ("APPROVER", "Approver", ["Approve or return", "Read workflows"]),
        ("PARTICIPANT", "Officer", ["Work tasks", "Start applications"]),
        ("AUDITOR", "Auditor", ["Read workflows", "Read approvals and versions"]),
    ];

    /// <summary>Tasks with a time limit: done on time, against done plus still open and overdue. Null when there are none.</summary>
    private const string SlaSql = """
        select case when count(*) = 0 then null
                    else round(100.0 * count(*) filter (where t.status = 'DONE' and t.completed_at <= t.due_at) / count(*))::int end
        from app_task t join application a on a.id = t.application_id join process p on p.id = a.process_id
        where t.due_at is not null and (t.status = 'DONE' or t.due_at < now())
        """;

    private const string LiveSql = """
        select count(distinct v.process_id)::int from deployment d join process_version v on v.id = d.version_id
        join process p on p.id = v.process_id where d.status = 'LIVE' and p.tenant_id = 'default'
        """;

    public async Task<AdminStats> StatsAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return new AdminStats(
            await c.ExecuteScalarAsync<int>("select count(*)::int from app_user where tenant_id = 'default' and active"),
            await c.ExecuteScalarAsync<int>("select count(*)::int from department where tenant_id = 'default'"),
            await c.ExecuteScalarAsync<int>(LiveSql),
            await c.ExecuteScalarAsync<int?>(SlaSql + " and p.tenant_id = 'default'"));
    }

    public async Task<List<AdminUserView>> UsersAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var rows = await c.QueryAsync<AppUser>($"{UserDirectory.Select} where u.tenant_id = 'default' order by u.active desc, u.name");
        return rows.Select(View).ToList();
    }

    private static AdminUserView View(AppUser u) => new(u.Username, u.Name, u.Email, u.Roles, u.Department, u.LastActiveAt, u.Active);

    [GeneratedRegex("[^a-z0-9._-]")]
    private static partial Regex NotUsername();

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    private static partial Regex Email();

    /// <summary>Adds a person with one realm role. The username is the part of the email before the @.</summary>
    public async Task<AdminUserView> AddUserAsync(string? name, string? email, string? role, string? department, string actor, CancellationToken ct)
    {
        name = name?.Trim() ?? "";
        email = email?.Trim().ToLowerInvariant() ?? "";
        if (name.Length is < 2 or > 200 || email.Length > 200 || !Email().IsMatch(email))
            throw new BadRequestException("Enter a name and a valid email address.");
        if (!RealmRoles.Any(r => r.Code == role)) throw new BadRequestException("Choose a role from the list.");

        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        long? departmentId = null;
        if (!string.IsNullOrWhiteSpace(department))
        {
            departmentId = await c.QuerySingleOrDefaultAsync<long?>(
                "select id from department where tenant_id = 'default' and lower(name) = lower(@name)", new { name = department.Trim() }, tx);
            if (departmentId is null)
            {
                var known = await c.QueryAsync<string>("select name from department where tenant_id = 'default' order by name", transaction: tx);
                throw new BadRequestException($"There is no department called \"{department.Trim()}\". Choose one of: {string.Join(", ", known)}.");
            }
        }
        if (await c.ExecuteScalarAsync<bool>("select exists (select 1 from app_user where tenant_id = 'default' and lower(email) = @email)", new { email }, tx))
            throw new ConflictException("Someone with that email address is already on the list.");

        var stem = NotUsername().Replace(email[..email.IndexOf('@')], "");
        if (stem.Length == 0) stem = "user";
        var username = stem;
        for (var i = 2; await c.ExecuteScalarAsync<bool>("select exists (select 1 from app_user where tenant_id = 'default' and username = @username)", new { username }, tx); i++)
            username = $"{stem}{i}";

        await c.ExecuteAsync("""
            insert into app_user (username, name, email, department_id, roles) values (@username, @name, @email, @departmentId, @roles)
            """, new { username, name, email, departmentId, roles = new[] { role! } }, tx);
        await Audit.WriteAsync(c, tx, actor, "ADD_USER", "USER", username, null, new { name, role = RealmRoles.First(r => r.Code == role).Name });
        await tx.CommitAsync(ct);
        return View((await c.QuerySingleAsync<AppUser>($"{UserDirectory.Select} where u.tenant_id = 'default' and u.username = @username", new { username }))!);
    }

    public async Task<AdminUserView> SetAccessAsync(string username, bool active, string actor, CancellationToken ct)
    {
        if (username == actor && !active) throw new ConflictException("You can't turn off your own access.");
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var user = await c.QuerySingleOrDefaultAsync<AppUser>(
            $"{UserDirectory.Select} where u.tenant_id = 'default' and u.username = @username for update of u", new { username }, tx)
            ?? throw new NotFoundException("That person was not found.");
        if (user.Active != active)
        {
            await c.ExecuteAsync("update app_user set active = @active where id = @Id", new { active, user.Id }, tx);
            await Audit.WriteAsync(c, tx, actor, "USER_ACCESS", "USER", username, null, new { name = user.Name, active });
            user.Active = active;
        }
        await tx.CommitAsync(ct);
        return View(user);
    }

    public async Task<List<RoleView>> RolesAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var counts = (await c.QueryAsync<(string Role, int Users)>("""
            select r as role, count(*)::int as users from app_user, unnest(roles) r where tenant_id = 'default' and active group by r
            """)).ToDictionary(x => x.Role, x => x.Users);
        return RealmRoles.Select(r => new RoleView(r.Code, r.Name, counts.GetValueOrDefault(r.Code), r.Permissions)).ToList();
    }

    private sealed class DepartmentRow
    {
        public long Id { get; set; }
        public string Name { get; set; } = "";
        public string? NameGu { get; set; }
        public string? Head { get; set; }
        public int Officers { get; set; }
        public int LiveServices { get; set; }
        public int? SlaMet { get; set; }
    }

    /// <summary>A department's services are the workflows owned by its people. ("dept"/"m": LiveSql and SlaSql use d, t, a, p, v.)</summary>
    public async Task<List<DepartmentView>> DepartmentsAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var rows = await c.QueryAsync<DepartmentRow>($"""
            select dept.id, dept.name, dept.name_gu, coalesce(h.name, dept.head_user) as head,
                   (select count(*)::int from app_user m where m.department_id = dept.id and m.active) as officers,
                   ({LiveSql} and p.owner_id in (select m.username from app_user m where m.department_id = dept.id)) as live_services,
                   ({SlaSql} and p.owner_id in (select m.username from app_user m where m.department_id = dept.id)) as sla_met
            from department dept left join app_user h on h.tenant_id = dept.tenant_id and h.username = dept.head_user
            where dept.tenant_id = 'default' order by dept.name
            """);
        return rows.Select(d => new DepartmentView(d.Id.ToString(), d.Name, d.NameGu, d.Head, d.Officers, d.LiveServices, d.SlaMet)).ToList();
    }

    public async Task<List<Policy>> PoliciesAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await Settings.PoliciesAsync(c);
    }

    public async Task<List<Policy>> SavePoliciesAsync(Dictionary<string, JsonElement> values, string actor, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        await Settings.SavePoliciesAsync(c, tx, values, actor);
        await tx.CommitAsync(ct);
        return await Settings.PoliciesAsync(c);
    }

    public async Task<AiSettingsView> AiAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await AiViewAsync(await Settings.AiAsync(c), ct);
    }

    public sealed record AiChange(string? Model, bool? Gujarati, bool? AutoFix, int? MaxSteps);

    public async Task<AiSettingsView> SaveAiAsync(AiChange change, string actor, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var old = await Settings.AiAsync(c, tx);
        var next = new AiPrefs(change.Model ?? old.Model, change.Gujarati ?? old.Gujarati, change.AutoFix ?? old.AutoFix, change.MaxSteps ?? old.MaxSteps);
        var saved = await Settings.SaveAiAsync(c, tx, next, actor);
        await tx.CommitAsync(ct);
        return await AiViewAsync(saved, ct);
    }

    private sealed record AiHealth(string? Llm);

    /// <summary>Whether the AI service has a key is asked from the AI service itself; the key never leaves it.</summary>
    private async Task<AiSettingsView> AiViewAsync(AiPrefs p, CancellationToken ct)
    {
        var configured = false;
        try
        {
            var h = await http.CreateClient("ai-health").GetFromJsonAsync<AiHealth>("/health", ct);
            configured = h?.Llm == "configured";
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException) { }
        return new AiSettingsView("OpenAI", p.Model, configured, p.Gujarati, p.AutoFix, p.MaxSteps);
    }

    public async Task<List<AuditLine>> AuditAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await AuditFeed.ReadAsync(c, null, 200);
    }
}
