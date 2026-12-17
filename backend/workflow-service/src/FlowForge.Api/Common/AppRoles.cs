namespace FlowForge.Api.Common;

/// <summary>Keycloak realm roles, as used in <c>[Authorize(Roles = ...)]</c>.</summary>
public static class AppRoles
{
    public const string Owner = "PROCESS_OWNER";
    public const string Approver = "APPROVER";
    public const string Admin = "ADMIN";

    /// <summary>Anyone who may read workflows: owners, approvers, admins and auditors.</summary>
    public const string Readers = "PROCESS_OWNER,APPROVER,ADMIN,AUDITOR";
}
