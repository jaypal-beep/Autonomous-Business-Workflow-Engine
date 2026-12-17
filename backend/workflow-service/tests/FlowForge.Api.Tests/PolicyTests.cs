using FlowForge.Api.Common;
using FlowForge.Api.Model;
using FlowForge.Api.Services;
using Xunit;

namespace FlowForge.Api.Tests;

public class PolicyTests
{
    private static readonly PolicyValues Defaults = new(MaxSlaDays: 30, MaxTotalDays: 45, GujaratiNames: false);

    /// <summary>The demo pack as seeded by 004_policy_pack.sql.</summary>
    private static readonly PolicyRule[] Pack =
    [
        new("P-LIC-01", "doc check", "ERROR", true), new("P-LIC-02", "inspection", "ERROR", true), new("P-LIC-03", "fee", "ERROR", true),
        new("P-LIC-04", "notify", "WARNING", true), new("P-LIC-05", "total", "WARNING", true),
    ];

    private static List<Issue> Check(ProcessModel pm, PolicyValues? p = null, int maxSteps = 30, IReadOnlyList<PolicyRule>? rules = null) =>
        PolicyCheck.Validate(pm, p ?? Defaults, maxSteps, rules ?? Pack);

    private static Step Sla(string id, int days, string? gu = null, string role = "CLERK", string? name = null) =>
        new(id, StepType.UserTask, name ?? id, gu, role, days);

    private static ProcessModel Line(string key, params Step[] middle)
    {
        Step[] steps = [new("s", StepType.Start, "Start"), .. middle, new("e", StepType.End, "End")];
        var flows = steps.Zip(steps.Skip(1), (a, b) => new Flow(a.Id, b.Id)).ToArray();
        return new ProcessModel(key, key, null, steps, flows);
    }

    [Fact]
    public void RealLicenceWorkflowPassesTheDefaultsAndThePack() =>
        Assert.DoesNotContain(Check(Fixtures.FireNoc), i => i.Severity == Severity.Error);

    [Fact]
    public void StepLongerThanTheLimitFails() =>
        Assert.Contains(Check(Line("t", Sla("a", 31))), i => i.Code == "P-02" && i.ElementId == "a" && i.Severity == Severity.Error);

    [Fact]
    public void LongestRouteTakesTheSlowerBranchAndIgnoresLoops()
    {
        // s → a(10) → d ⇢ b(20) → e, d ⇢ c(5) → e, and b loops back to a.
        Step[] steps = [new("s", StepType.Start, "Start"), Sla("a", 10), new("d", StepType.Decision, "D"), Sla("b", 20), Sla("c", 5), new("e", StepType.End, "End")];
        Flow[] flows = [new("s", "a"), new("a", "d"), new("d", "b", "x > 1"), new("d", "c", "x <= 1"), new("b", "e"), new("b", "a"), new("c", "e")];
        var pm = Fixtures.Model(steps, flows);
        Assert.Equal(30, PolicyCheck.LongestRouteDays(pm));
        var late = Check(pm, Defaults with { MaxTotalDays = 29 }).Single(i => i.Code == "P-LIC-05");
        Assert.Equal(Severity.Warning, late.Severity); // the pack's stored severity
        Assert.DoesNotContain(Check(pm), i => i.Code == "P-LIC-05");
    }

    [Fact]
    public void GujaratiNamesOnlyWhenTurnedOn()
    {
        var pm = Line("t", Sla("a", 1), Sla("b", 1, "ચકાસણી"));
        Assert.DoesNotContain(Check(pm), i => i.Code == "P-03");
        Assert.Equal("a", Check(pm, Defaults with { GujaratiNames = true }).Single(i => i.Code == "P-03").ElementId);
    }

    [Fact]
    public void TooManyStepsFails() => Assert.Contains(Check(Line("t", Sla("a", 1), Sla("b", 1), Sla("c", 1)), maxSteps: 4), i => i.Code == "P-01");

    [Fact]
    public void LicenceWithoutInspectionOrDocumentCheckFails()
    {
        // FR-004.4 acceptance: the demo pack catches a missing inspection step.
        var pm = Line("shop_licence", Sla("apply", 1, role: "APPLICANT", name: "Submit application"), Sla("approve", 2, role: "SECTION_OFFICER", name: "Approve licence"));
        var issues = Check(pm);
        Assert.Contains(issues, i => i.Code == "P-LIC-02" && i.Severity == Severity.Error);
        Assert.Contains(issues, i => i.Code == "P-LIC-01" && i.ElementId == "approve");
        Assert.DoesNotContain(Check(Line("water_connection", Sla("approve", 2, name: "Approve"))), i => i.Code.StartsWith("P-LIC-0") && i.Code != "P-LIC-05");
    }

    [Fact]
    public void ApprovalThatCanSkipTheDocumentCheckFails()
    {
        // s → d ⇢ docs → ok, d ⇢ ok directly: "Approve licence" is reachable without the check.
        Step[] steps = [new("s", StepType.Start, "Start"), new("d", StepType.Decision, "Fast track?"), Sla("docs", 1, name: "Document scrutiny"),
                        Sla("inspect", 1, role: "HEALTH_INSPECTOR", name: "Site inspection"), Sla("ok", 1, role: "SECTION_OFFICER", name: "Approve licence"),
                        new("e", StepType.End, "Issued")];
        Flow[] flows = [new("s", "d"), new("d", "docs", "fast == false"), new("d", "inspect"), new("docs", "inspect"), new("inspect", "ok"), new("ok", "e")];
        var pm = new ProcessModel("trade_licence", "Trade Licence", null, steps, flows);
        Assert.Contains(Check(pm), i => i.Code == "P-LIC-01" && i.ElementId == "ok");
    }

    [Fact]
    public void FeeNeedsASeniorApproverAndRejectionNeedsANotice()
    {
        Step[] steps = [new("s", StepType.Start, "Start"), new("pay", StepType.UserTask, "Pay fee", null, "APPLICANT", 1, [new FormField("fee", "Fee", null, "number", true)]),
                        new("d", StepType.Decision, "OK?"), Sla("ok", 1, role: "SECTION_OFFICER", name: "Approve"), new("e", StepType.End, "Done"),
                        new("no", StepType.End, "Rejected")];
        Flow[] flows = [new("s", "pay"), new("pay", "d"), new("d", "ok", "fee > 0"), new("d", "no"), new("ok", "e")];
        var issues = Check(new ProcessModel("t", "Test", null, steps, flows));
        Assert.Contains(issues, i => i.Code == "P-LIC-03");
        Assert.Contains(issues, i => i.Code == "P-LIC-04" && i.ElementId == "no" && i.Severity == Severity.Warning);
        Assert.DoesNotContain(Check(new ProcessModel("t", "Test", null, steps, flows), rules: []), i => i.Code.StartsWith("P-LIC"));
    }

    [Theory]
    [InlineData(new double[0], null)]
    [InlineData(new[] { 3.0 }, 3.0)]
    [InlineData(new[] { 4.0, 1.0, 2.0 }, 2.0)]
    [InlineData(new[] { 1.0, 2.0, 3.0, 4.0 }, 2.5)]
    public void Median(double[] values, double? expected) => Assert.Equal(expected, InsightsService.Median(values));
}

public class ManualEditTests
{
    private static readonly string[] Known = ["APPLICANT", "CLERK"];

    [Fact]
    public void RealWorkflowIsAccepted() => ManualEdit.Check(Fixtures.FireNoc with { }, Fixtures.Roles);

    [Theory]
    [InlineData("x", 1, "CLERK")]         // name too short
    [InlineData("Check docs", 91, "CLERK")] // time limit too long
    [InlineData("Check docs", 1, "NOBODY")] // unknown role
    public void BadStepIsRefused(string name, int days, string role)
    {
        Step[] steps = [new("s", StepType.Start, "Start"), new("a", StepType.UserTask, name, null, role, days), new("e", StepType.End, "End")];
        var pm = Fixtures.Model(steps, [new("s", "a"), new("a", "e")]);
        Assert.Throws<BadRequestException>(() => ManualEdit.Check(pm, Known));
    }

    [Fact]
    public void ConnectionToAMissingStepIsRefused()
    {
        Step[] steps = [new("s", StepType.Start, "Start"), new("e", StepType.End, "End")];
        Assert.Throws<BadRequestException>(() => ManualEdit.Check(Fixtures.Model(steps, [new("s", "ghost")]), Known));
    }
}

public class TrackerTests
{
    [Fact]
    public void NextStepsFollowTheDefaultRouteAndSkipMachines()
    {
        // open at a → decision d: rule ⇢ x, default ⇢ svc (service) → b → e
        Step[] steps = [new("s", StepType.Start, "Start"), new("a", StepType.UserTask, "A", Role: "CLERK"), new("d", StepType.Decision, "D"),
                        new("x", StepType.UserTask, "X", Role: "CLERK"), new("svc", StepType.ServiceTask, "Send SMS"),
                        new("b", StepType.UserTask, "B", Role: "CLERK"), new("e", StepType.End, "End")];
        Flow[] flows = [new("s", "a"), new("a", "d"), new("d", "x", "n > 1"), new("d", "svc"), new("svc", "b"), new("x", "e"), new("b", "e")];
        var ahead = ApplicationService.Ahead(Fixtures.Model(steps, flows), ["a"], ["a"]);
        Assert.Equal(["b"], ahead.Select(s => s.Id));
    }
}

public class CalendarTests
{
    [Fact]
    public void SkipsSundaysAndHolidays()
    {
        var cal = new SlaCalendar([1, 2, 3, 4, 5, 6], [new Holiday("2027-01-26", "Republic Day")]);
        // Saturday 23 Jan 2027, 10:00 IST. +2 working days: Mon 25, (Tue 26 holiday), Wed 27.
        var from = new DateTime(2027, 1, 23, 4, 30, 0, DateTimeKind.Utc);
        Assert.Equal(new DateTime(2027, 1, 27, 4, 30, 0, DateTimeKind.Utc), cal.AddWorkingDays(from, 2));
    }
}
