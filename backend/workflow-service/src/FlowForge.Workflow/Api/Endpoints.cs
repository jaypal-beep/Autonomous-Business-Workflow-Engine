using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text.Json;
using Dapper;
using FlowForge.Workflow.Model;
using FlowForge.Workflow.Services;
using Npgsql;

namespace FlowForge.Workflow.Api;

/// <summary>HTTP API. Same paths and JSON as the first (Java) service, so the web app did not change.</summary>
public static class Endpoints
{
    public sealed record GenerateRequest(string? Description, string? Language);
    public sealed record RefineRequest(string? Message, string? Language);
    public sealed record SubmitRequest(string? Comment);
    public sealed record DecisionRequest(string? Decision, string? Comment);
    public sealed record CompleteRequest(Dictionary<string, JsonElement>? Values);

    private const string Owner = "PROCESS_OWNER", Approver = "APPROVER";
    private static readonly string[] Readers = [Owner, Approver, "ADMIN", "AUDITOR"];

    public static void MapFlowForge(this WebApplication app)
    {
        app.MapGet("/api/public/status", Status);
        app.MapGet("/api/me", (ClaimsPrincipal u) => new
        {
            username = u.UserName(),
            name = u.FindFirst("name")?.Value ?? u.UserName(),
            roles = u.RoleList(),
            groups = u.Groups(),
        }).RequireAuthorization();

        var p = app.MapGroup("/api/v1/processes");
        p.MapGet("", (VersionService s, CancellationToken ct) => s.ListAsync(ct)).RequireAuthorization(r => r.RequireRole(Readers));

        p.MapPost("/generate", async (GenerateRequest req, VersionService s, ClaimsPrincipal u, CancellationToken ct) =>
        {
            var d = req.Description?.Trim() ?? "";
            if (d.Length is < 10 or > 8000) throw new BadRequestException("Describe the process in 10 to 8000 characters.");
            return await s.GenerateAsync(d, Lang(req.Language), u.UserName(), ct);
        }).RequireAuthorization(r => r.RequireRole(Owner));

        p.MapPost("/{key}/refine", async (string key, RefineRequest req, VersionService s, ClaimsPrincipal u, CancellationToken ct) =>
        {
            var m = req.Message?.Trim() ?? "";
            if (m.Length is < 3 or > 2000) throw new BadRequestException("Write what to change in 3 to 2000 characters.");
            return await s.RefineAsync(Key(key), m, Lang(req.Language), u.UserName(), ct);
        }).RequireAuthorization(r => r.RequireRole(Owner));

        p.MapGet("/{key}/latest", async (string key, VersionService s, CancellationToken ct) =>
            await s.GetAsync(Key(key), null, ct) is { } v ? Results.Ok(v) : Results.NotFound())
            .RequireAuthorization(r => r.RequireRole(Readers));
        p.MapGet("/{key}/versions", (string key, VersionService s, CancellationToken ct) => s.VersionsAsync(Key(key), ct))
            .RequireAuthorization(r => r.RequireRole(Readers));
        p.MapGet("/{key}/versions/{number:int}", async (string key, int number, VersionService s, CancellationToken ct) =>
            await s.GetAsync(Key(key), number, ct) is { } v ? Results.Ok(v) : Results.NotFound())
            .RequireAuthorization(r => r.RequireRole(Readers));
        p.MapPost("/{key}/versions/{number:int}/restore", (string key, int number, VersionService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.RestoreAsync(Key(key), number, u.UserName(), ct)).RequireAuthorization(r => r.RequireRole(Owner));
        p.MapGet("/{key}/conversation", (string key, VersionService s, CancellationToken ct) => s.ConversationAsync(Key(key), ct))
            .RequireAuthorization(r => r.RequireRole(Readers));

        p.MapPost("/{key}/test", (string key, LifecycleService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.TestAsync(Key(key), u.UserName(), ct)).RequireAuthorization(r => r.RequireRole(Owner));
        p.MapPost("/{key}/submit", async (string key, SubmitRequest req, LifecycleService s, ClaimsPrincipal u, CancellationToken ct) =>
        {
            await s.SubmitAsync(Key(key), Limit(req.Comment, 1000), u.UserName(), ct);
            return new { status = "PENDING_APPROVAL" };
        }).RequireAuthorization(r => r.RequireRole(Owner));
        p.MapPost("/{key}/go-live", (string key, LifecycleService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.GoLiveAsync(Key(key), u.UserName(), ct)).RequireAuthorization(r => r.RequireRole(Owner));

        app.MapGet("/api/v1/approvals", (LifecycleService s, CancellationToken ct) => s.PendingAsync(ct))
            .RequireAuthorization(r => r.RequireRole(Approver));
        app.MapPost("/api/v1/approvals/{id:long}/decision", async (long id, DecisionRequest req, LifecycleService s, ClaimsPrincipal u, CancellationToken ct) =>
        {
            var approve = req.Decision switch
            {
                "APPROVE" => true,
                "RETURN" => false,
                _ => throw new BadRequestException("Decision must be APPROVE or RETURN."),
            };
            await s.DecideAsync(id, approve, Limit(req.Comment, 1000), u.UserName(), ct);
            return new { status = approve ? "APPROVED" : "RETURNED" };
        }).RequireAuthorization(r => r.RequireRole(Approver));

        app.MapGet("/api/v1/services", (ApplicationService s, CancellationToken ct) => s.LiveServicesAsync(ct)).RequireAuthorization();
        app.MapPost("/api/v1/services/{key}/start", (string key, ApplicationService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.StartAsync(Key(key), u.UserName(), ct)).RequireAuthorization();
        app.MapGet("/api/v1/applications/mine", (ApplicationService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.MineAsync(u.UserName(), ct)).RequireAuthorization();
        app.MapGet("/api/v1/tasks", (ApplicationService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.InboxAsync(u.UserName(), u.Groups(), ct)).RequireAuthorization();
        app.MapGet("/api/v1/tasks/{id:guid}", (Guid id, ApplicationService s, ClaimsPrincipal u, CancellationToken ct) =>
            s.DetailAsync(id, u.UserName(), u.Groups(), ct)).RequireAuthorization();
        app.MapPost("/api/v1/tasks/{id:guid}/complete", async (Guid id, CompleteRequest req, ApplicationService s, ClaimsPrincipal u, CancellationToken ct) =>
        {
            await s.CompleteAsync(id, req.Values, u.UserName(), u.Groups(), ct);
            return new { status = "DONE" };
        }).RequireAuthorization();
    }

    /// <summary>Public: which parts are up, for the status card and the deployment portal.</summary>
    private static async Task<IResult> Status(NpgsqlDataSource db, IHttpClientFactory http, IConfiguration cfg, CancellationToken ct)
    {
        string dbState, aiState;
        try
        {
            await using var c = await db.OpenConnectionAsync(ct);
            await c.ExecuteScalarAsync<int>("select 1");
            dbState = "UP";
        }
        catch (Exception) { dbState = "DOWN"; }
        try
        {
            using var res = await http.CreateClient("ai-health").GetAsync("/health", ct);
            aiState = res.IsSuccessStatusCode ? "UP" : "DOWN";
        }
        catch (Exception) { aiState = "DOWN"; }
        return Results.Ok(new
        {
            service = "flowforge-workflow",
            version = cfg["APP_VERSION"] ?? "0.2.0",
            database = dbState,
            workflowEngine = dbState, // the executor runs in-process and keeps its state in the database
            aiService = aiState,
        });
    }

    private static string Key(string key) =>
        ModelValidator.IsValidId(key) ? key : throw new BadRequestException("That workflow name is not valid.");

    private static string Lang(string? l) => l switch
    {
        null or "" or "en" => "en",
        "gu" => "gu",
        _ => throw new BadRequestException("Language must be en or gu."),
    };

    private static string? Limit(string? s, int max) =>
        s is not null && s.Length > max ? throw new BadRequestException($"Keep comments under {max} characters.") : s;
}
