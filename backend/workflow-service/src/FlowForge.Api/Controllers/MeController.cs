using FlowForge.Api.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Who is signed in: name, realm roles and business groups.</summary>
[ApiController]
[Route("api/me")]
[Authorize]
public sealed class MeController : ControllerBase
{
    [HttpGet]
    public IActionResult Get() => Ok(new
    {
        username = User.UserName(),
        name = User.FindFirst("name")?.Value ?? User.UserName(),
        roles = User.RoleList(),
        groups = User.Groups(),
    });
}
