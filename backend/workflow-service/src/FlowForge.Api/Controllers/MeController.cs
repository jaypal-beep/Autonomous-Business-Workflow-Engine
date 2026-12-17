using FlowForge.Api.Common;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Who is signed in: name, realm roles and business groups.</summary>
[ApiController]
[Route("api/me")]
[Authorize]
public sealed class MeController(UserDirectory users, IConfiguration cfg) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        // With Keycloak, the admin's user list learns about people as they sign in.
        if (Auth.Mode(cfg) == AuthMode.Keycloak) await users.SyncFromTokenAsync(User, ct);
        return Ok(new
        {
            username = User.UserName(),
            name = User.FindFirst("name")?.Value ?? User.UserName(),
            roles = User.RoleList(),
            groups = User.Groups(),
        });
    }
}
