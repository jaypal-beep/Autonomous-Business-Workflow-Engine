using System.Text.Json;
using FlowForge.Api.Common;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Master admin screens. Admins only; every change is written to the audit log.</summary>
[ApiController]
[Route("api/v1/admin")]
[Authorize(Roles = AppRoles.Admin)]
public sealed class AdminController(AdminService admin) : ControllerBase
{
    public sealed record AddUserRequest(string? Name, string? Email, string? Role, string? Department);
    public sealed record AccessRequest(bool Active);
    public sealed record UpdateUserRequest(string[]? Roles, string[]? Groups, string? Department);
    public sealed record BusinessRoleRequest(string? Code, string? NameEn, string? NameGu, bool Active = true);
    public sealed record DepartmentRequest(string? Id, string? Name, string? NameGu, string? HeadUser);
    public sealed record PolicyRuleRequest(string? Code, string? Description, string? Severity, bool Active = true);

    [HttpGet("stats")]
    public Task<AdminStats> Stats(CancellationToken ct) => admin.StatsAsync(ct);

    [HttpGet("users")]
    public Task<List<AdminUserView>> Users(CancellationToken ct) => admin.UsersAsync(ct);

    [HttpPost("users")]
    public Task<AdminUserView> AddUser(AddUserRequest req, CancellationToken ct) =>
        admin.AddUserAsync(req.Name, req.Email, req.Role, req.Department, User.UserName(), ct);

    [HttpPost("users/{id}/access")]
    public Task<AdminUserView> Access(string id, AccessRequest req, CancellationToken ct) =>
        admin.SetAccessAsync(Input.Limit(id, 100) ?? "", req.Active, User.UserName(), ct);

    [HttpPut("users/{id}")]
    public Task<AdminUserView> UpdateUser(string id, UpdateUserRequest req, CancellationToken ct) =>
        admin.UpdateUserAsync(Input.Limit(id, 100) ?? "", req.Roles, req.Groups, req.Department, User.UserName(), ct);

    [HttpGet("business-roles")]
    public Task<List<BusinessRole>> BusinessRoles(CancellationToken ct) => admin.BusinessRolesAsync(ct);

    [HttpPut("business-roles/{code}")]
    public Task<BusinessRole> SaveBusinessRole(string code, BusinessRoleRequest req, CancellationToken ct) =>
        admin.SaveBusinessRoleAsync(Input.Limit(code, 40) ?? "", req.Code, req.NameEn, req.NameGu, req.Active, User.UserName(), ct);

    [HttpPost("departments")]
    public Task<DepartmentView> AddDepartment(DepartmentRequest req, CancellationToken ct) =>
        admin.SaveDepartmentAsync(null, req.Name, req.NameGu, req.HeadUser, User.UserName(), ct);

    [HttpPut("departments/{id:long}")]
    public Task<DepartmentView> SaveDepartment(long id, DepartmentRequest req, CancellationToken ct) =>
        admin.SaveDepartmentAsync(id, req.Name, req.NameGu, req.HeadUser, User.UserName(), ct);

    [HttpGet("policy-pack")]
    public Task<PolicyPackView> PolicyPack(CancellationToken ct) => admin.PolicyPackAsync(ct);

    [HttpPut("policy-pack/{code}")]
    public Task<PolicyRule> SavePolicyRule(string code, PolicyRuleRequest req, CancellationToken ct) =>
        admin.SavePolicyRuleAsync(Input.Limit(code, 32) ?? "", req.Description, req.Severity, req.Active, User.UserName(), ct);

    [HttpGet("sla-calendar")]
    public Task<SlaCalendar> Calendar(CancellationToken ct) => admin.CalendarAsync(ct);

    [HttpPut("sla-calendar")]
    public Task<SlaCalendar> SaveCalendar(SlaCalendar req, CancellationToken ct) => admin.SaveCalendarAsync(req, User.UserName(), ct);

    [HttpGet("roles")]
    public Task<List<RoleView>> Roles(CancellationToken ct) => admin.RolesAsync(ct);

    [HttpGet("departments")]
    public Task<List<DepartmentView>> Departments(CancellationToken ct) => admin.DepartmentsAsync(ct);

    [HttpGet("policies")]
    public Task<List<Policy>> Policies(CancellationToken ct) => admin.PoliciesAsync(ct);

    [HttpPut("policies")]
    public Task<List<Policy>> SavePolicies(Dictionary<string, JsonElement> values, CancellationToken ct) =>
        admin.SavePoliciesAsync(values, User.UserName(), ct);

    [HttpGet("ai-settings")]
    public Task<AiSettingsView> Ai(CancellationToken ct) => admin.AiAsync(ct);

    [HttpPut("ai-settings")]
    public Task<AiSettingsView> SaveAi(AdminService.AiChange change, CancellationToken ct) => admin.SaveAiAsync(change, User.UserName(), ct);

    [HttpGet("audit")]
    public Task<List<AuditLine>> Audit(CancellationToken ct) => admin.AuditAsync(ct);
}

/// <summary>Overview KPIs. Process owners (without Admin) see their own workflows; everyone else sees all.</summary>
[ApiController]
[Route("api/v1/insights")]
[Authorize(Roles = AppRoles.Readers)]
public sealed class InsightsController(InsightsService insights) : ControllerBase
{
    [HttpGet]
    public Task<Insights> Get(CancellationToken ct)
    {
        var roles = User.RoleList();
        var own = roles.Contains(AppRoles.Owner) && !roles.Contains(AppRoles.Admin);
        return insights.GetAsync(own ? User.UserName() : null, ct);
    }
}
