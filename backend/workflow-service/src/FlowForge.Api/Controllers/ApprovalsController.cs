using FlowForge.Api.Common;
using FlowForge.Api.Contracts;
using FlowForge.Api.Engine;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Maker-checker: versions waiting for a decision, and the decision itself.</summary>
[ApiController]
[Route("api/v1/approvals")]
[Authorize(Roles = AppRoles.Approver)]
public sealed class ApprovalsController(LifecycleService lifecycle) : ControllerBase
{
    [HttpGet]
    public Task<List<ApprovalItem>> Pending(CancellationToken ct) => lifecycle.PendingAsync(ct);

    [HttpPost("{id:long}/decision")]
    public async Task<IActionResult> Decide(long id, DecisionRequest req, CancellationToken ct)
    {
        var approve = req.Decision switch
        {
            "APPROVE" => true,
            "RETURN" => false,
            _ => throw new BadRequestException("Decision must be APPROVE or RETURN."),
        };
        await lifecycle.DecideAsync(id, approve, Input.Limit(req.Comment, 1000), User.UserName(), ct);
        return Ok(new { status = approve ? "APPROVED" : "RETURNED" });
    }
}
