using FlowForge.Api.Common;
using FlowForge.Api.Contracts;
using FlowForge.Api.Engine;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Live services anyone signed in can apply for.</summary>
[ApiController]
[Route("api/v1/services")]
[Authorize]
public sealed class CitizenServicesController(ApplicationService applications) : ControllerBase
{
    [HttpGet]
    public Task<List<LiveService>> Live(CancellationToken ct) => applications.LiveServicesAsync(ct);

    [HttpPost("{key}/start")]
    public Task<Started> Start(string key, CancellationToken ct) => applications.StartAsync(Input.Key(key), User.UserName(), ct);
}
