using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Dapper;
using FlowForge.Api.Common;
using Npgsql;

namespace FlowForge.Api.Services;

public sealed record AdminStats(int ActiveUsers, int Departments, int LiveWorkflows, int? WithinSla);
public sealed record AdminUserView(string Id, string Name, string? Email, string[] Roles, string[] Groups, string? Department, DateTime? LastActive,
                                   bool Active);
public sealed record BusinessRole(string Code, string NameEn, string? NameGu, bool Active, int Users);
public sealed record PolicyPackView(string Name, List<PolicyRule> Rules);
public sealed record AiUsage(int Calls, long Tokens, double AvgSeconds, int Failed);
public sealed record RoleView(string Code, string Name, int Users, string[] Permissions);
public sealed record DepartmentView(string Id, string Name, string? NameGu, string? Head, int Officers, int LiveServices, int? SlaMet);
public sealed record AiSettingsView(string Provider, string Model, bool KeyConfigured, bool Gujarati, bool AutoFix, int MaxSteps,
                                    double Temperature, int TimeoutSec, AiUsage Usage);

/// <summary>Master admin: people and access, departments, policies, AI settings and the audit log. Every change is audited.</summary>
public sealed partial class AdminService(NpgsqlDataSource db, IHttpClientFactory http, IConfiguration cfg)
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

    private static AdminUserView View(AppUser u) => new(u.Username, u.Name, u.Email, u.Roles, u.Groups, u.Department, u.LastActiveAt, u.Active);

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
        var departmentId = await DepartmentIdAsync(c, tx, department);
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

    /// <summary>
    /// Changes what a person may do: realm roles, business roles (groups) and department. With Keycloak, roles and groups live in
    /// Keycloak, so only the department can change here; asking for more is refused with a message (UC-08).
    /// </summary>
    public async Task<AdminUserView> UpdateUserAsync(string username, string[]? roles, string[]? groups, string? department, string actor,
                                                     CancellationToken ct)
    {
        roles = (roles ?? []).Select(r => r?.Trim() ?? "").Distinct().ToArray();
        groups = (groups ?? []).Select(g => g?.Trim() ?? "").Distinct().ToArray();
        if (roles.Length == 0) throw new BadRequestException("Give the person at least one role.");
        if (roles.FirstOrDefault(r => !RealmRoles.Any(x => x.Code == r)) is { } badRole) throw new BadRequestException($"\"{badRole}\" is not a role.");
        if (username == actor && !roles.Contains(AppRoles.Admin)) throw new ConflictException("You can't remove your own Master admin role.");

        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var user = await c.QuerySingleOrDefaultAsync<AppUser>(
            $"{UserDirectory.Select} where u.tenant_id = 'default' and u.username = @username for update of u", new { username }, tx)
            ?? throw new NotFoundException("That person was not found.");
        if (groups.Length > 0)
        {
            var known = (await c.QueryAsync<string>("select code from role_catalogue where tenant_id = 'default' and active and code = any(@groups)",
                new { groups }, tx)).ToHashSet();
            if (groups.FirstOrDefault(g => !known.Contains(g)) is { } badGroup)
                throw new BadRequestException($"\"{badGroup}\" is not an active role in the role catalogue.");
        }
        var departmentId = await DepartmentIdAsync(c, tx, department);
        var sameAccess = user.Roles.Order().SequenceEqual(roles.Order()) && user.Groups.Order().SequenceEqual(groups.Order());
        if (!sameAccess && Auth.Mode(cfg) == AuthMode.Keycloak)
            throw new ConflictException("Roles for this person are managed in Keycloak. Change them there; they update here when the person next signs in.");

        await c.ExecuteAsync("update app_user set roles = @roles, groups = @groups, department_id = @departmentId where id = @Id",
            new { roles, groups, departmentId, user.Id }, tx);
        await Audit.WriteAsync(c, tx, actor, "CHANGE_ACCESS", "USER", username, null, new
        {
            name = user.Name,
            from = new { roles = user.Roles, groups = user.Groups, department = user.Department },
            to = new { roles, groups, department = string.IsNullOrWhiteSpace(department) ? null : department.Trim() },
        });
        if (!user.Groups.Order().SequenceEqual(groups.Order())) await Checks.RecheckDraftsAsync(c, tx); // who holds a role changed (V-13)
        await tx.CommitAsync(ct);
        return View(await c.QuerySingleAsync<AppUser>($"{UserDirectory.Select} where u.tenant_id = 'default' and u.username = @username", new { username }));
    }

    /// <summary>Department name → id; empty means none. An unknown name is refused with the list of names.</summary>
    private static async Task<long?> DepartmentIdAsync(NpgsqlConnection c, NpgsqlTransaction tx, string? department)
    {
        if (string.IsNullOrWhiteSpace(department)) return null;
        var id = await c.QuerySingleOrDefaultAsync<long?>(
            "select id from department where tenant_id = 'default' and lower(name) = lower(@name)", new { name = department.Trim() }, tx);
        if (id is not null) return id;
        var known = await c.QueryAsync<string>("select name from department where tenant_id = 'default' order by name", transaction: tx);
        throw new BadRequestException($"There is no department called \"{department.Trim()}\". Choose one of: {string.Join(", ", known)}.");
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

    // ---- Role catalogue (UC-08, FR-015): business roles that steps are given to, held by people as groups ----

    [GeneratedRegex("^[A-Z][A-Z0-9_]{1,39}$")]
    private static partial Regex RoleCode();

    private const string BusinessRoleSql = """
        select r.code, r.name_en, r.name_gu, r.active,
               (select count(*)::int from app_user u where u.tenant_id = r.tenant_id and u.active and r.code = any(u.groups)) as users
        from role_catalogue r where r.tenant_id = 'default'
        """;

    public async Task<List<BusinessRole>> BusinessRolesAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<BusinessRole>(BusinessRoleSql + " order by r.active desc, r.name_en")).ToList();
    }

    /// <summary>Adds a role, or changes its names and whether it is active. The code never changes.</summary>
    public async Task<BusinessRole> SaveBusinessRoleAsync(string code, string? bodyCode, string? nameEn, string? nameGu, bool active, string actor,
                                                          CancellationToken ct)
    {
        code = code.Trim();
        if (!RoleCode().IsMatch(code)) throw new BadRequestException("A role code is 2 to 40 capital letters, digits or _, starting with a letter, like TOWN_PLANNER.");
        if (bodyCode is not null && bodyCode.Trim() != code) throw new BadRequestException("A role's code can't be changed. Add a new role instead.");
        nameEn = nameEn?.Trim() ?? "";
        nameGu = string.IsNullOrWhiteSpace(nameGu) ? null : nameGu.Trim();
        if (nameEn.Length is < 2 or > 80) throw new BadRequestException("The English name must be 2 to 80 characters.");
        if (nameGu?.Length > 120) throw new BadRequestException("The Gujarati name can be at most 120 characters.");

        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var old = await c.QuerySingleOrDefaultAsync<BusinessRole>(BusinessRoleSql + " and r.code = @code for update of r", new { code }, tx);
        await c.ExecuteAsync("""
            insert into role_catalogue (code, name_en, name_gu, active) values (@code, @nameEn, @nameGu, @active)
            on conflict (tenant_id, code) do update set name_en = excluded.name_en, name_gu = excluded.name_gu, active = excluded.active
            """, new { code, nameEn, nameGu, active }, tx);
        var now = await c.QuerySingleAsync<BusinessRole>(BusinessRoleSql + " and r.code = @code", new { code }, tx);
        if (old != now)
        {
            await Audit.WriteAsync(c, tx, actor, "CHANGE_ROLE", "ROLE", code, null, new
            {
                name = nameEn,
                from = old is null ? null : new { old.NameEn, old.NameGu, old.Active },
                to = new { now.NameEn, now.NameGu, now.Active },
            });
            if (old?.Active != now.Active) await Checks.RecheckDraftsAsync(c, tx); // known roles changed (UC-08)
        }
        await tx.CommitAsync(ct);
        return now;
    }

    // ---- Departments ----

    public async Task<DepartmentView> SaveDepartmentAsync(long? id, string? name, string? nameGu, string? headUser, string actor, CancellationToken ct)
    {
        name = name?.Trim() ?? "";
        nameGu = string.IsNullOrWhiteSpace(nameGu) ? null : nameGu.Trim();
        headUser = string.IsNullOrWhiteSpace(headUser) ? null : headUser.Trim();
        if (name.Length is < 2 or > 80) throw new BadRequestException("A department name must be 2 to 80 characters.");
        if (nameGu?.Length > 120) throw new BadRequestException("The Gujarati name can be at most 120 characters.");

        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        if (headUser is not null && !await c.ExecuteScalarAsync<bool>(
                "select exists (select 1 from app_user where tenant_id = 'default' and username = @headUser and active)", new { headUser }, tx))
            throw new BadRequestException("Choose a head from the people who can sign in.");
        if (await c.ExecuteScalarAsync<bool>(
                "select exists (select 1 from department where tenant_id = 'default' and lower(name) = lower(@name) and id <> coalesce(@id, -1))",
                new { name, id }, tx))
            throw new ConflictException($"There is already a department called \"{name}\".");

        if (id is null)
        {
            id = await c.QuerySingleAsync<long>(
                "insert into department (name, name_gu, head_user) values (@name, @nameGu, @headUser) returning id", new { name, nameGu, headUser }, tx);
            await Audit.WriteAsync(c, tx, actor, "ADD_DEPARTMENT", "DEPARTMENT", id.ToString(), null, new { name, head = headUser });
        }
        else
        {
            var old = await c.QuerySingleOrDefaultAsync<(string Name, string? NameGu, string? Head)>(
                "select name, name_gu, head_user from department where tenant_id = 'default' and id = @id for update", new { id }, tx);
            if (old.Name is null) throw new NotFoundException("That department was not found.");
            await c.ExecuteAsync("update department set name = @name, name_gu = @nameGu, head_user = @headUser where id = @id",
                new { name, nameGu, headUser, id }, tx);
            await Audit.WriteAsync(c, tx, actor, "CHANGE_DEPARTMENT", "DEPARTMENT", id.ToString(), null, new
            {
                name,
                from = new { name = old.Name, nameGu = old.NameGu, head = old.Head },
                to = new { name, nameGu, head = headUser },
            });
        }
        await tx.CommitAsync(ct);
        return (await DepartmentsAsync(ct)).Single(d => d.Id == id.ToString());
    }

    // ---- Policy pack (SRS §8.2) ----

    public async Task<PolicyPackView> PolicyPackAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return new PolicyPackView(PolicyPack.Name, await PolicyPack.AllAsync(c));
    }

    /// <summary>Severity and on/off change; the description changes only when a new one of 10 to 300 characters is sent.</summary>
    public async Task<PolicyRule> SavePolicyRuleAsync(string code, string? description, string? severity, bool active, string actor, CancellationToken ct)
    {
        if (severity is not ("ERROR" or "WARNING")) throw new BadRequestException("Severity must be ERROR or WARNING.");
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var old = (await PolicyPack.AllAsync(c, tx)).FirstOrDefault(r => r.Code == code) ?? throw new NotFoundException("That rule is not in the policy pack.");
        var text = description?.Trim() is { Length: >= 10 and <= 300 } d ? d : old.Description;
        var now = new PolicyRule(code, text, severity, active);
        if (now != old)
        {
            await c.ExecuteAsync("""
                update policy_rule set description = @Description, severity = @Severity, active = @Active where tenant_id = 'default' and code = @Code
                """, now, tx);
            await Audit.WriteAsync(c, tx, actor, "CHANGE_POLICY_RULE", "POLICY", code, null, new
            {
                from = new { old.Severity, old.Active }, to = new { now.Severity, now.Active },
            });
            await Checks.RecheckDraftsAsync(c, tx);
        }
        await tx.CommitAsync(ct);
        return now;
    }

    // ---- Working calendar (FR-015) ----

    public async Task<SlaCalendar> CalendarAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await Settings.CalendarAsync(c);
    }

    public async Task<SlaCalendar> SaveCalendarAsync(SlaCalendar? next, string actor, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var saved = await Settings.SaveCalendarAsync(c, tx, next, actor);
        await tx.CommitAsync(ct);
        return saved;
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
        await Checks.RecheckDraftsAsync(c, tx);
        await tx.CommitAsync(ct);
        return await Settings.PoliciesAsync(c);
    }

    public async Task<AiSettingsView> AiAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await AiViewAsync(await Settings.AiAsync(c), ct);
    }

    public sealed record AiChange(string? Model, bool? Gujarati, bool? AutoFix, int? MaxSteps, double? Temperature, int? TimeoutSec);

    public async Task<AiSettingsView> SaveAiAsync(AiChange change, string actor, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await using var tx = await c.BeginTransactionAsync(ct);
        var old = await Settings.AiAsync(c, tx);
        var next = new AiPrefs(change.Model ?? old.Model, change.Gujarati ?? old.Gujarati, change.AutoFix ?? old.AutoFix, change.MaxSteps ?? old.MaxSteps,
                               change.Temperature ?? old.Temperature, change.TimeoutSec ?? old.TimeoutSec);
        var saved = await Settings.SaveAiAsync(c, tx, next, actor);
        if (saved.MaxSteps != old.MaxSteps) await Checks.RecheckDraftsAsync(c, tx);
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
        await using var c = await db.OpenConnectionAsync(ct);
        var usage = await c.QuerySingleAsync<AiUsage>("""
            select count(*)::int as calls, coalesce(sum(tokens), 0)::bigint as tokens,
                   coalesce(round(avg(latency_ms) / 1000.0, 1), 0)::float8 as avg_seconds,
                   (count(*) filter (where not ok))::int as failed
            from ai_call where tenant_id = 'default' and at > now() - interval '30 days'
            """);
        return new AiSettingsView("OpenAI", p.Model, configured, p.Gujarati, p.AutoFix, p.MaxSteps, p.Temperature, p.TimeoutSec, usage);
    }

    public async Task<List<AuditLine>> AuditAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await AuditFeed.ReadAsync(c, null, 200);
    }
}
