using FlowForge.Api.Common;
using FlowForge.Api.Contracts;
using FlowForge.Api.Engine;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>The signed-in user's own applications and where each one is now.</summary>
[ApiController]
[Route("api/v1/applications")]
[Authorize]
public sealed class ApplicationsController(ApplicationService applications) : ControllerBase
{
    [HttpGet("mine")]
    public Task<List<ApplicationItem>> Mine(CancellationToken ct) => applications.MineAsync(User.UserName(), ct);

    /// <summary>Tracker: for the applicant, officers who have or had a task on it, admins and auditors (404 for anyone else).</summary>
    [HttpGet("{id:guid}")]
    public Task<ApplicationDetail> Track(Guid id, CancellationToken ct) =>
        applications.TrackAsync(id, User.UserName(), User.Groups(), User.RoleList(), ct);
}
