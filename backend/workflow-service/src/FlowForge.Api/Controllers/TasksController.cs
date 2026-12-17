using FlowForge.Api.Common;
using FlowForge.Api.Contracts;
using FlowForge.Api.Engine;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Task inbox: the user's own steps and open steps for their teams.</summary>
[ApiController]
[Route("api/v1/tasks")]
[Authorize]
public sealed class TasksController(ApplicationService applications) : ControllerBase
{
    [HttpGet]
    public Task<List<TaskItem>> Inbox(CancellationToken ct) => applications.InboxAsync(User.UserName(), User.Groups(), ct);

    [HttpGet("{id:guid}")]
    public Task<TaskDetail> Detail(Guid id, CancellationToken ct) => applications.DetailAsync(id, User.UserName(), User.Groups(), ct);

    [HttpPost("{id:guid}/claim")]
    public Task<TaskItem> Claim(Guid id, CancellationToken ct) => applications.ClaimAsync(id, User.UserName(), User.Groups(), ct);

    [HttpPost("{id:guid}/complete")]
    public async Task<IActionResult> Complete(Guid id, CompleteRequest req, CancellationToken ct)
    {
        await applications.CompleteAsync(id, req.Values, User.UserName(), User.Groups(), ct);
        return Ok(new { status = "DONE" });
    }
}
