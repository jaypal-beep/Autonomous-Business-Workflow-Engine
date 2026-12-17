using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace FlowForge.Api.Common;

/// <summary>
/// Keycloak: Keycloak signs the tokens; realm roles and groups come from the token.
/// Local (Development only): this service signs the tokens itself and roles and groups come from <c>app_user</c>, so
/// the app runs without Keycloak. Set <c>AUTH_MODE=Local</c>; the service refuses to start that way in any other environment.
/// </summary>
public enum AuthMode { Keycloak, Local }

/// <summary>Signs local sign-in tokens with a key made at start-up and never stored: restarting signs everyone out.</summary>
public sealed class LocalTokens
{
    public const string Issuer = "flowforge-local";
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(12);
    public SymmetricSecurityKey Key { get; } = new(RandomNumberGenerator.GetBytes(32));

    public (string Token, DateTime ExpiresAt) Issue(string username)
    {
        var expires = DateTime.UtcNow.Add(Lifetime);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = Issuer,
            Expires = expires,
            Claims = new Dictionary<string, object> { ["sub"] = username, ["preferred_username"] = username },
            SigningCredentials = new SigningCredentials(Key, SecurityAlgorithms.HmacSha256),
        });
        return (token, expires);
    }
}

/// <summary>Sign-in: realm roles become role claims, business groups become "group" claims.</summary>
public static class Auth
{
    public const string RoleClaim = "role";
    public const string GroupClaim = "group";

    public static AuthMode Mode(IConfiguration cfg) =>
        string.Equals(cfg["AUTH_MODE"], "Local", StringComparison.OrdinalIgnoreCase) ? AuthMode.Local : AuthMode.Keycloak;

    public static void AddFlowForgeAuth(this IServiceCollection services, IConfiguration cfg, IHostEnvironment env)
    {
        var mode = Mode(cfg);
        if (mode == AuthMode.Local && !env.IsDevelopment())
            throw new InvalidOperationException("AUTH_MODE=Local signs people in without a password and only works in the Development environment.");

        var local = new LocalTokens();
        services.AddSingleton(local);
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
        {
            o.MapInboundClaims = false;
            var common = new TokenValidationParameters
            {
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                NameClaimType = "preferred_username",
                RoleClaimType = RoleClaim,
                ClockSkew = TimeSpan.FromSeconds(30),
            };
            if (mode == AuthMode.Local)
            {
                common.ValidIssuer = LocalTokens.Issuer;
                common.ValidAudience = LocalTokens.Issuer;
                common.IssuerSigningKey = local.Key;
            }
            else
            {
                var kc = (cfg["KEYCLOAK_INTERNAL_URL"] ?? "http://keycloak:8080/auth").TrimEnd('/');
                var realm = cfg["KEYCLOAK_REALM"] ?? "flowforge";
                // Keys come from Keycloak inside the compose network. Tokens carry the public issuer URL (whatever host the
                // browser used), so the issuer is not compared; the signature, expiry and realm keys are.
                o.MetadataAddress = $"{kc}/realms/{realm}/.well-known/openid-configuration";
                o.RequireHttpsMetadata = false;
                common.ValidateIssuer = false;
                common.ValidateAudience = false;
            }
            o.TokenValidationParameters = common;
            o.Events = new SignInEvents(mode);
        });
        services.AddAuthorization();
    }

    /// <summary>After the signature checks out: turned-off people are refused, and roles and groups are added.</summary>
    private sealed class SignInEvents(AuthMode mode) : JwtBearerEvents
    {
        public override async Task TokenValidated(TokenValidatedContext ctx)
        {
            if (ctx.Principal?.Identity is not ClaimsIdentity id) { ctx.Fail("No identity."); return; }
            var users = ctx.HttpContext.RequestServices.GetRequiredService<UserDirectory>();
            var user = await users.FindAsync(ctx.Principal.UserName(), ctx.HttpContext.RequestAborted);
            if (mode == AuthMode.Local)
            {
                if (user is not { Active: true }) { ctx.Fail("This person can't sign in."); return; }
                id.AddClaim(new Claim("name", user.Name));
                if (user.Email is not null) id.AddClaim(new Claim("email", user.Email));
                foreach (var r in user.Roles) id.AddClaim(new Claim(RoleClaim, r));
                foreach (var g in user.Groups) id.AddClaim(new Claim(GroupClaim, g));
            }
            else
            {
                if (user is { Active: false }) { ctx.Fail("Access was turned off by an admin."); return; }
                AddRolesAndGroups(ctx.Principal);
            }
            if (user is not null) await users.TouchAsync(user.Username, ctx.HttpContext.RequestAborted);
        }
    }

    /// <summary>realm_access.roles → role claims; groups ("/CLERK" or "CLERK") → group claims.</summary>
    public static void AddRolesAndGroups(ClaimsPrincipal principal)
    {
        if (principal.Identity is not ClaimsIdentity id) return;
        var realmAccess = id.FindFirst("realm_access")?.Value;
        if (!string.IsNullOrEmpty(realmAccess))
        {
            using var doc = JsonDocument.Parse(realmAccess);
            if (doc.RootElement.TryGetProperty("roles", out var roles) && roles.ValueKind == JsonValueKind.Array)
                foreach (var r in roles.EnumerateArray())
                    if (r.GetString() is { } role) id.AddClaim(new Claim(RoleClaim, role));
        }
        foreach (var g in id.FindAll("groups").Select(c => c.Value).ToList())
            id.AddClaim(new Claim(GroupClaim, g.TrimStart('/')));
    }

    public static string UserName(this ClaimsPrincipal user) =>
        user.FindFirst("preferred_username")?.Value ?? user.FindFirst("sub")?.Value ?? "unknown";

    public static List<string> Groups(this ClaimsPrincipal user) => user.FindAll(GroupClaim).Select(c => c.Value).Distinct().ToList();

    public static List<string> RoleList(this ClaimsPrincipal user) => user.FindAll(RoleClaim).Select(c => c.Value).Distinct().ToList();
}
