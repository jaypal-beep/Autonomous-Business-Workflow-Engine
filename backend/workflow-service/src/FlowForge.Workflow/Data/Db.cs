using System.Data;
using System.Globalization;
using System.Text.Json;
using Dapper;
using Npgsql;

namespace FlowForge.Workflow.Data;

/// <summary>Shared JSON settings and helpers for jsonb columns and workflow variables.</summary>
public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static string Write<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T Read<T>(string json) => JsonSerializer.Deserialize<T>(json, Options)
        ?? throw new InvalidOperationException("Empty JSON for " + typeof(T).Name);

    /// <summary>jsonb object → variables with plain values (bool, long, double, string) the rules can compare.</summary>
    public static Dictionary<string, object?> ReadVariables(string? json)
    {
        var vars = new Dictionary<string, object?>();
        if (string.IsNullOrWhiteSpace(json)) return vars;
        using var doc = JsonDocument.Parse(json);
        foreach (var p in doc.RootElement.EnumerateObject()) vars[p.Name] = Plain(p.Value);
        return vars;
    }

    public static object? Plain(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        JsonValueKind.Number => e.TryGetInt64(out var l) ? (object)l : e.GetDouble(),
        JsonValueKind.String => e.GetString(),
        JsonValueKind.Null or JsonValueKind.Undefined => null,
        _ => e.GetRawText(),
    };
}

/// <summary>Runs the embedded SQL migrations once, in name order, under a lock so parallel starts are safe.</summary>
public static class Migrator
{
    public static async Task RunAsync(NpgsqlDataSource ds, ILogger log, CancellationToken ct = default)
    {
        await using var c = await ds.OpenConnectionAsync(ct);
        await c.ExecuteAsync("select pg_advisory_lock(727001)");
        try
        {
            await c.ExecuteAsync("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
            var applied = (await c.QueryAsync<string>("select name from schema_migrations")).ToHashSet();
            var asm = typeof(Migrator).Assembly;
            foreach (var res in asm.GetManifestResourceNames().Where(n => n.EndsWith(".sql", StringComparison.Ordinal)).Order(StringComparer.Ordinal))
            {
                var name = res[(res.IndexOf(".Sql.", StringComparison.Ordinal) + 5)..];
                if (applied.Contains(name)) continue;
                await using var stream = asm.GetManifestResourceStream(res)!;
                using var reader = new StreamReader(stream);
                var sql = await reader.ReadToEndAsync(ct);
                await using var tx = await c.BeginTransactionAsync(ct);
                await c.ExecuteAsync(sql, transaction: tx);
                await c.ExecuteAsync("insert into schema_migrations (name) values (@name)", new { name }, tx);
                await tx.CommitAsync(ct);
                log.LogInformation("Applied migration {Name}", name);
            }
        }
        finally
        {
            await c.ExecuteAsync("select pg_advisory_unlock(727001)");
        }
    }
}

/// <summary>Builds the connection string from settings plus the generated password file (never from git).</summary>
public static class DbSetup
{
    public static string ConnectionString(IConfiguration cfg)
    {
        var b = new NpgsqlConnectionStringBuilder
        {
            Host = cfg["DB_HOST"] ?? "database",
            Port = 5432,
            Database = cfg["POSTGRES_DB"] ?? "flowforge",
            Username = cfg["POSTGRES_USER"] ?? "flowforge",
            Password = (cfg["db_password"] ?? "").Trim(),
            MaxPoolSize = 30,
        };
        return b.ConnectionString;
    }

    /// <summary>Lets Dapper map snake_case columns to PascalCase properties.</summary>
    public static void ConfigureDapper() => DefaultTypeMap.MatchNamesWithUnderscores = true;
}
