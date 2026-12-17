using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Npgsql;

namespace FlowForge.Api.Controllers;

/// <summary>Public: which parts are up, for the status card and the deployment portal.</summary>
[ApiController]
[Route("api/public/status")]
[AllowAnonymous]
public sealed class StatusController(NpgsqlDataSource db, IHttpClientFactory http, IConfiguration cfg) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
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
        return Ok(new
        {
            service = "flowforge-workflow",
            version = cfg["APP_VERSION"] ?? "0.2.0",
            database = dbState,
            workflowEngine = dbState, // the executor runs in-process and keeps its state in the database
            aiService = aiState,
        });
    }
}
