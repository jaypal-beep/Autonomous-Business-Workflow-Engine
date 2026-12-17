using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace FlowForge.Workflow.Api;

/// <summary>Keycloak sign-in: realm roles become role claims, business groups become "group" claims.</summary>
public static class Auth
{
    public const string RoleClaim = "role";
    public const string GroupClaim = "group";

    public static void AddKeycloak(this IServiceCollection services, IConfiguration cfg)
    {
        var kc = (cfg["KEYCLOAK_INTERNAL_URL"] ?? "http://keycloak:8080/auth").TrimEnd('/');
        var realm = cfg["KEYCLOAK_REALM"] ?? "flowforge";
        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
        {
            // Keys come from Keycloak inside the compose network. Tokens carry the public issuer URL (whatever host the
            // browser used), so the issuer is not compared; the signature, expiry and realm keys are.
            o.MetadataAddress = $"{kc}/realms/{realm}/.well-known/openid-configuration";
            o.RequireHttpsMetadata = false;
            o.MapInboundClaims = false;
            o.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = false,
                ValidateAudience = false,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                NameClaimType = "preferred_username",
                RoleClaimType = RoleClaim,
                ClockSkew = TimeSpan.FromSeconds(30),
            };
            o.Events = new JwtBearerEvents { OnTokenValidated = ctx => { AddRolesAndGroups(ctx.Principal!); return Task.CompletedTask; } };
        });
        services.AddAuthorization();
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
