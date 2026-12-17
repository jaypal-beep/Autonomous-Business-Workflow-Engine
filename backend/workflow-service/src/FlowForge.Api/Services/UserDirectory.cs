using System.Security.Claims;
using Dapper;
using FlowForge.Api.Common;
using Npgsql;

namespace FlowForge.Api.Services;

/// <summary>A person in <c>app_user</c>.</summary>
public sealed class AppUser
{
    public long Id { get; set; }
    public string Username { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Email { get; set; }
    public string? Department { get; set; }
    public string[] Roles { get; set; } = [];
    public string[] Groups { get; set; } = [];
    public bool Active { get; set; }
    public DateTime? LastActiveAt { get; set; }
}

/// <summary>Reads and keeps <c>app_user</c> up to date for sign-in, the admin screens and display names.</summary>
public sealed class UserDirectory(NpgsqlDataSource db)
{
    internal const string Select = """
        select u.id, u.username, u.name, u.email, d.name as department, u.roles, u.groups, u.active, u.last_active_at
        from app_user u left join department d on d.id = u.department_id
        """;

    public async Task<AppUser?> FindAsync(string username, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return await c.QuerySingleOrDefaultAsync<AppUser>($"{Select} where u.tenant_id = 'default' and u.username = @username", new { username });
    }

    /// <summary>Last active time, written at most once a minute per person.</summary>
    public async Task TouchAsync(string username, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        await c.ExecuteAsync("""
            update app_user set last_active_at = now()
            where tenant_id = 'default' and username = @username and (last_active_at is null or last_active_at < now() - interval '1 minute')
            """, new { username });
    }

    /// <summary>Keycloak sign-in: adds the person, or refreshes name, email, roles and groups from the token.</summary>
    public async Task SyncFromTokenAsync(ClaimsPrincipal user, CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        var email = user.FindFirst("email")?.Value;
        await c.ExecuteAsync("""
            insert into app_user (username, name, email, roles, groups, last_active_at)
            values (@username, @name, @email, @roles, @groups, now())
            on conflict (tenant_id, username) do update
              set name = excluded.name, email = coalesce(excluded.email, app_user.email),
                  roles = excluded.roles, groups = excluded.groups, last_active_at = now()
            """, new
        {
            username = user.UserName(),
            name = user.FindFirst("name")?.Value ?? user.UserName(),
            email = string.IsNullOrWhiteSpace(email) ? null : email,
            roles = user.RoleList().ToArray(),
            groups = user.Groups().ToArray(),
        });
    }

    /// <summary>People who may sign in locally, for the "sign in as" list.</summary>
    public async Task<List<AppUser>> ActiveAsync(CancellationToken ct)
    {
        await using var c = await db.OpenConnectionAsync(ct);
        return (await c.QueryAsync<AppUser>($"{Select} where u.tenant_id = 'default' and u.active order by u.name")).ToList();
    }
}

/// <summary>Local sign-in only: on an empty directory, adds departments and one person per role so the app can be used at once.</summary>
public static class LocalSeed
{
    private sealed record Person(string Username, string Name, string Department, string[] Roles, string[] Groups);

    private static readonly (string Name, string NameGu, string Head)[] Departments =
    [
        ("Urban Development", "શહેરી વિકાસ", "meena"),
        ("Licensing", "પરવાના", "amit"),
        ("Health", "આરોગ્ય", "sunil"),
        ("Fire & Emergency", "અગ્નિશમન", "arjun"),
        ("Revenue", "મહેસૂલ", "kavita"),
        ("IT Cell", "આઈટી સેલ", "nisha"),
    ];

    private static readonly Person[] People =
    [
        new("rakesh", "Rakesh Patel", "Urban Development", ["PROCESS_OWNER"], []),
        new("meena", "Meena Shah", "Urban Development", ["APPROVER"], ["DEPUTY_COMMISSIONER"]),
        new("nisha", "Nisha Rao", "IT Cell", ["ADMIN"], []),
        new("kavita", "Kavita Rao", "Revenue", ["AUDITOR"], []),
        new("amit", "Amit Desai", "Licensing", ["PARTICIPANT"], ["CLERK"]),
        new("rohan", "Rohan Trivedi", "Licensing", ["PARTICIPANT"], ["SECTION_OFFICER"]),
        new("sunil", "Sunil Parmar", "Health", ["PARTICIPANT"], ["HEALTH_INSPECTOR"]),
        new("arjun", "Arjun Mehta", "Fire & Emergency", ["PARTICIPANT"], ["FIRE_OFFICER"]),
        new("priya", "Priya Joshi", "", ["PARTICIPANT"], ["APPLICANT"]),
    ];

    public static async Task RunAsync(NpgsqlDataSource ds, ILogger log)
    {
        await using var c = await ds.OpenConnectionAsync();
        if (await c.ExecuteScalarAsync<long>("select count(*) from app_user where tenant_id = 'default'") > 0) return;
        await using var tx = await c.BeginTransactionAsync();
        foreach (var d in Departments)
            await c.ExecuteAsync("""
                insert into department (name, name_gu, head_user) values (@Name, @NameGu, @Head) on conflict (tenant_id, name) do nothing
                """, new { d.Name, d.NameGu, d.Head }, tx);
        foreach (var p in People)
            await c.ExecuteAsync("""
                insert into app_user (username, name, email, department_id, roles, groups)
                values (@Username, @Name, @email, (select id from department where tenant_id = 'default' and name = @Department), @Roles, @Groups)
                """, new { p.Username, p.Name, email = $"{p.Username}@flowforge.local", p.Department, p.Roles, p.Groups }, tx);
        await tx.CommitAsync();
        log.LogInformation("Local sign-in: added {Count} people and {Departments} departments", People.Length, Departments.Length);
    }
}
