using System.Text.RegularExpressions;
using Dapper;
using FlowForge.Api.Engine;
using FlowForge.Api.Model;
using Npgsql;

namespace FlowForge.Api.Services;

/// <summary>A rule of the policy pack (table <c>policy_rule</c>).</summary>
public sealed record PolicyRule(string Code, string Description, string Severity, bool Active);

/// <summary>
/// Every check a new version gets: the structural checks (<see cref="ModelValidator"/>), the admin's policies, the
/// active rules of the policy pack, and a warning for roles nobody holds (FR-004.3).
/// </summary>
public static class Checks
{
    private sealed class RoleRow
    {
        public string Code { get; set; } = "";
        public string NameEn { get; set; } = "";
        public int Holders { get; set; }
    }

    public static async Task<List<Issue>> RunAsync(NpgsqlConnection c, NpgsqlTransaction? tx, ProcessModel pm)
    {
        var roles = (await c.QueryAsync<RoleRow>("""
            select r.code, r.name_en,
                   (select count(*)::int from app_user u where u.tenant_id = r.tenant_id and u.active and r.code = any(u.groups)) as holders
            from role_catalogue r where r.tenant_id = 'default' and r.active
            """, transaction: tx)).ToList();
        var issues = ModelValidator.Validate(pm, roles.Select(r => r.Code).ToList());

        // FR-004.3: a known role that nobody holds yet. The applicant is the citizen, so it never needs holders.
        var byCode = roles.ToDictionary(r => r.Code);
        foreach (var s in pm.StepList.Where(s => s.Type == StepType.UserTask && s.Role is not null && s.Role != Roles.Applicant))
            if (byCode.TryGetValue(s.Role!, out var r) && r.Holders == 0)
                issues.Add(Issue.Warning("V-13", s.Id, $"No one holds the role {r.NameEn}, so nobody could work on \"{s.NameEn}\"."));

        var rules = await PolicyPack.ActiveRulesAsync(c, tx);
        issues.AddRange(PolicyCheck.Validate(pm, await Settings.PolicyValuesAsync(c, tx), (await Settings.AiAsync(c, tx)).MaxSteps, rules));
        return issues;
    }

    private sealed class Draft
    {
        public long VersionId { get; set; }
        public long ProcessId { get; set; }
        public string Pm { get; set; } = "";
        public string Status { get; set; } = "";
        public string? BpmnXml { get; set; }
    }

    /// <summary>
    /// UC-08: after a role, policy or rule change, checks the latest editable version of every workflow again, so the
    /// studio shows the new result. A version that now has errors goes back to Draft; one that is now clean becomes Checked.
    /// </summary>
    public static async Task<int> RecheckDraftsAsync(NpgsqlConnection c, NpgsqlTransaction tx)
    {
        var drafts = await c.QueryAsync<Draft>("""
            select v.id as version_id, v.process_id, v.pm_json::text as pm, v.status, v.bpmn_xml
            from process p
            join lateral (select * from process_version v where v.process_id = p.id order by v.number desc limit 1) v on true
            where p.tenant_id = 'default' and v.status in ('DRAFT', 'CHECKED', 'TESTED', 'RETURNED') and not v.frozen
            """, transaction: tx);
        var n = 0;
        foreach (var d in drafts)
        {
            var pm = Data.Json.Read<ProcessModel>(d.Pm);
            var issues = await RunAsync(c, tx, pm);
            var ok = !ModelValidator.HasErrors(issues);
            var status = !ok ? "DRAFT" : d.Status == "DRAFT" ? "CHECKED" : d.Status;
            var xml = ok ? d.BpmnXml ?? BpmnGenerator.Generate(pm) : d.BpmnXml;
            await c.ExecuteAsync("insert into validation_report (version_id, status, issues) values (@VersionId, @s, @issues::jsonb)",
                new { d.VersionId, s = ok ? "PASSED" : "FAILED", issues = Data.Json.Write(issues) }, tx);
            if (status != d.Status || xml != d.BpmnXml)
            {
                await c.ExecuteAsync("update process_version set status = @status, bpmn_xml = @xml where id = @VersionId", new { status, xml, d.VersionId }, tx);
                await c.ExecuteAsync("update process set status = @status, updated_at = now() where id = @ProcessId", new { status, d.ProcessId }, tx);
            }
            n++;
        }
        return n;
    }
}

/// <summary>The policy pack: stored in <c>policy_rule</c>, each rule checked by C# code with the same code.</summary>
public static class PolicyPack
{
    public const string Name = "Urban Licensing";

    public static async Task<List<PolicyRule>> AllAsync(NpgsqlConnection c, NpgsqlTransaction? tx = null) =>
        (await c.QueryAsync<PolicyRule>(
            "select code, description, severity, active from policy_rule where tenant_id = 'default' order by code", transaction: tx)).ToList();

    public static async Task<List<PolicyRule>> ActiveRulesAsync(NpgsqlConnection c, NpgsqlTransaction? tx) =>
        (await AllAsync(c, tx)).Where(r => r.Active).ToList();
}

/// <summary>Tenant policies (admin screen) and the policy pack, on top of the structural checks.</summary>
public static partial class PolicyCheck
{
    [GeneratedRegex("licen[cs]e", RegexOptions.IgnoreCase)] private static partial Regex Licence();
    [GeneratedRegex(@"document|scrutin|verif", RegexOptions.IgnoreCase)] private static partial Regex DocumentCheck();
    [GeneratedRegex(@"approv|sanction|grant", RegexOptions.IgnoreCase)] private static partial Regex Approval();
    [GeneratedRegex(@"inspect", RegexOptions.IgnoreCase)] private static partial Regex Inspection();
    [GeneratedRegex(@"reject|refus|deni|declin", RegexOptions.IgnoreCase)] private static partial Regex Rejection();
    [GeneratedRegex(@"notif|inform|sms|e-?mail|letter|intimat|reason", RegexOptions.IgnoreCase)] private static partial Regex Notice();
    [GeneratedRegex(@"\b(\w*fee\w*)\b", RegexOptions.IgnoreCase)] private static partial Regex FeeVariable();

    /// <summary>Roles at Deputy Commissioner level or above (P-LIC-03).</summary>
    private static readonly HashSet<string> Senior = ["DEPUTY_COMMISSIONER", "ADDITIONAL_COMMISSIONER", "COMMISSIONER"];

    public static List<Issue> Validate(ProcessModel pm, PolicyValues p, int maxSteps, IReadOnlyList<PolicyRule> rules)
    {
        var issues = new List<Issue>();
        if (pm.StepList.Count > maxSteps)
            issues.Add(Issue.Error("P-01", null, $"This workflow has {pm.StepList.Count} steps. The most allowed is {maxSteps}."));
        foreach (var s in pm.StepList.Where(s => s.Type == StepType.UserTask))
        {
            if (s.SlaDays > p.MaxSlaDays)
                issues.Add(Issue.Error("P-02", s.Id, $"\"{s.NameEn}\" has {s.SlaDays} days. The longest time limit for one step is {p.MaxSlaDays} days."));
            if (p.GujaratiNames && string.IsNullOrWhiteSpace(s.NameGu))
                issues.Add(Issue.Error("P-03", s.Id, $"\"{s.NameEn}\" needs a Gujarati name."));
        }
        foreach (var r in rules)
        {
            var severity = r.Severity == "WARNING" ? Severity.Warning : Severity.Error;
            foreach (var (element, message) in Rule(r.Code, pm, p))
                issues.Add(new Issue(r.Code, severity, element, message));
        }
        return issues;
    }

    private static bool IsLicence(ProcessModel pm) => Licence().IsMatch(pm.Key) || Licence().IsMatch(pm.NameEn);
    private static bool Matches(Step s, Regex re) => re.IsMatch(s.Id) || re.IsMatch(s.NameEn);
    private static IEnumerable<Step> People(ProcessModel pm) => pm.StepList.Where(s => s.Type == StepType.UserTask);

    private static IEnumerable<(string? Element, string Message)> Rule(string code, ProcessModel pm, PolicyValues p)
    {
        switch (code)
        {
            case "P-LIC-01" when IsLicence(pm):
            {
                // Every route from the start to an approval passes a document check.
                var docs = People(pm).Where(s => Matches(s, DocumentCheck())).Select(s => s.Id).ToHashSet();
                var approvals = People(pm).Where(s => Matches(s, Approval()) && !docs.Contains(s.Id)).ToList();
                if (approvals.Count == 0) yield break;
                var start = pm.StepList.FirstOrDefault(s => s.Type == StepType.Start);
                if (start is null) yield break;
                var reachable = Reach(pm, start.Id, stopAt: docs);
                foreach (var a in approvals.Where(a => reachable.Contains(a.Id)))
                    yield return (a.Id, docs.Count == 0
                        ? $"Add a document verification step before \"{a.NameEn}\". Licence workflows need one."
                        : $"\"{a.NameEn}\" can be reached without document verification. Put a document check before it on every route.");
                break;
            }
            case "P-LIC-02" when IsLicence(pm):
                if (!People(pm).Any(s => Matches(s, Inspection()) || (s.Role ?? "").Contains("INSPECTOR", StringComparison.Ordinal)))
                    yield return (null, "Licence workflows must have an inspection step. Add a site inspection.");
                break;
            case "P-LIC-03":
            {
                // The workflow takes a fee (a form field or a rule mentions one): a senior officer must approve somewhere.
                var mentionsFee = pm.StepList.SelectMany(s => s.FormList).Any(f => f.Key.Contains("fee", StringComparison.OrdinalIgnoreCase))
                                  || pm.FlowList.Any(f => f.Condition is { } c && FeeVariable().IsMatch(c));
                if (mentionsFee && !People(pm).Any(s => s.Role is { } r && Senior.Contains(r)))
                    yield return (null, "This workflow takes a fee. Fees above ₹5,000 need approval by a Deputy Commissioner or above. Add that step.");
                break;
            }
            case "P-LIC-04":
                foreach (var end in pm.StepList.Where(s => s.Type == StepType.End && Matches(s, Rejection())))
                    if (!NoticeBefore(pm, end.Id))
                        yield return (end.Id, $"Before \"{end.NameEn}\", tell the applicant the reason (for example an SMS or letter step).");
                break;
            case "P-LIC-05":
            {
                var total = LongestRouteDays(pm);
                if (total > p.MaxTotalDays)
                    yield return (null, $"The longest route takes {total} days. The most allowed for a service is {p.MaxTotalDays} days.");
                break;
            }
        }
    }

    /// <summary>Steps reachable from <paramref name="from"/> without passing through <paramref name="stopAt"/>.</summary>
    private static HashSet<string> Reach(ProcessModel pm, string from, HashSet<string> stopAt)
    {
        var outs = pm.FlowList.GroupBy(f => f.Source).ToDictionary(g => g.Key, g => g.Select(f => f.Target).ToList());
        var seen = new HashSet<string>();
        var todo = new Queue<string>([from]);
        while (todo.Count > 0)
        {
            var id = todo.Dequeue();
            if (!seen.Add(id) || stopAt.Contains(id)) continue;
            foreach (var n in outs.GetValueOrDefault(id) ?? []) todo.Enqueue(n);
        }
        return seen;
    }

    /// <summary>Walking back from a rejection end, is there a notice step before the route splits off at a decision?</summary>
    private static bool NoticeBefore(ProcessModel pm, string endId)
    {
        var ins = pm.FlowList.GroupBy(f => f.Target).ToDictionary(g => g.Key, g => g.Select(f => f.Source).ToList());
        var steps = pm.StepList.GroupBy(s => s.Id).ToDictionary(g => g.Key, g => g.First());
        var seen = new HashSet<string>();
        var todo = new Queue<string>(ins.GetValueOrDefault(endId) ?? []);
        while (todo.Count > 0)
        {
            var id = todo.Dequeue();
            if (!seen.Add(id) || !steps.TryGetValue(id, out var s)) continue;
            if (s.Type is StepType.UserTask or StepType.ServiceTask && Matches(s, Notice())) return true;
            if (s.Type is StepType.Decision or StepType.Start) continue;
            foreach (var prev in ins.GetValueOrDefault(id) ?? []) todo.Enqueue(prev);
        }
        return false;
    }

    /// <summary>Most time-limit days on any route from the start to an end, without going round a loop twice.</summary>
    internal static int LongestRouteDays(ProcessModel pm)
    {
        var steps = pm.StepList.GroupBy(s => s.Id).ToDictionary(g => g.Key, g => g.First());
        var outs = pm.FlowList.GroupBy(f => f.Source).ToDictionary(g => g.Key, g => g.Select(f => f.Target).ToList());
        var start = pm.StepList.FirstOrDefault(s => s.Type == StepType.Start);
        if (start is null) return 0;
        var best = 0;
        var seen = new HashSet<string>();
        var budget = 20_000; // the graphs are small; this only guards against a pathological model
        void Walk(string id, int days)
        {
            if (--budget < 0 || !steps.TryGetValue(id, out var s) || !seen.Add(id)) return;
            days += s.SlaDays ?? 0;
            best = Math.Max(best, days);
            foreach (var next in outs.GetValueOrDefault(id) ?? []) Walk(next, days);
            seen.Remove(id);
        }
        Walk(start.Id, 0);
        return best;
    }
}
