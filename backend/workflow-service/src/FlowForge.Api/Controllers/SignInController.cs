using FlowForge.Api.Common;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>
/// How the web app signs people in. With Keycloak (the default) it only answers the mode.
/// With <c>AUTH_MODE=Local</c> (Development only) it also lists the people and signs one in, without a password.
/// </summary>
[ApiController]
[AllowAnonymous]
public sealed class SignInController(IConfiguration cfg, UserDirectory users, LocalTokens tokens) : ControllerBase
{
    public sealed record SignInRequest(string? Username);

    [HttpGet("api/public/auth-config")]
    public IActionResult Config() => Ok(new { mode = Auth.Mode(cfg) == AuthMode.Local ? "local" : "keycloak" });

    [HttpGet("api/local-auth/users")]
    public async Task<IActionResult> People(CancellationToken ct)
    {
        if (Auth.Mode(cfg) != AuthMode.Local) return NotFound();
        var list = await users.ActiveAsync(ct);
        return Ok(list.Select(u => new { username = u.Username, name = u.Name, department = u.Department, roles = u.Roles, groups = u.Groups }));
    }

    [HttpPost("api/local-auth/sign-in")]
    public async Task<IActionResult> SignIn(SignInRequest req, CancellationToken ct)
    {
        if (Auth.Mode(cfg) != AuthMode.Local) return NotFound();
        var user = await users.FindAsync(req.Username?.Trim() ?? "", ct);
        if (user is not { Active: true }) throw new ForbiddenException("This person can't sign in. Ask an admin to turn their access on.");
        var (token, expiresAt) = tokens.Issue(user.Username);
        return Ok(new { token, expiresAt });
    }
}
