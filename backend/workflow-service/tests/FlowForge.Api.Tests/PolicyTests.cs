using FlowForge.Api.Model;
using FlowForge.Api.Services;
using Xunit;

namespace FlowForge.Api.Tests;

public class PolicyTests
{
    private static readonly PolicyValues Defaults = new(MaxSlaDays: 30, MaxTotalDays: 45, GujaratiNames: false);

    private static Step Sla(string id, int days, string? gu = null) => new(id, StepType.UserTask, id, gu, "CLERK", days);

    private static ProcessModel Line(params Step[] middle)
    {
        Step[] steps = [new("s", StepType.Start, "Start"), .. middle, new("e", StepType.End, "End")];
        var flows = steps.Zip(steps.Skip(1), (a, b) => new Flow(a.Id, b.Id)).ToArray();
        return Fixtures.Model(steps, flows);
    }

    [Fact]
    public void RealWorkflowPassesTheDefaults() => Assert.Empty(PolicyCheck.Validate(Fixtures.FireNoc, Defaults, 30));

    [Fact]
    public void StepLongerThanTheLimitFails()
    {
        var issues = PolicyCheck.Validate(Line(Sla("a", 31)), Defaults, 30);
        Assert.Contains(issues, i => i.Code == "P-02" && i.ElementId == "a" && i.Severity == Severity.Error);
    }

    [Fact]
    public void LongestRouteTakesTheSlowerBranchAndIgnoresLoops()
    {
        // s → a(10) → d ⇢ b(20) → e, d ⇢ c(5) → e, and b loops back to a.
        Step[] steps = [new("s", StepType.Start, "Start"), Sla("a", 10), new("d", StepType.Decision, "D"), Sla("b", 20), Sla("c", 5), new("e", StepType.End, "End")];
        Flow[] flows = [new("s", "a"), new("a", "d"), new("d", "b", "x > 1"), new("d", "c", "x <= 1"), new("b", "e"), new("b", "a"), new("c", "e")];
        var pm = Fixtures.Model(steps, flows);
        Assert.Equal(30, PolicyCheck.LongestRouteDays(pm));
        Assert.Contains(PolicyCheck.Validate(pm, Defaults with { MaxTotalDays = 29 }, 30), i => i.Code == "P-04");
        Assert.DoesNotContain(PolicyCheck.Validate(pm, Defaults, 30), i => i.Code == "P-04");
    }

    [Fact]
    public void GujaratiNamesOnlyWhenTurnedOn()
    {
        var pm = Line(Sla("a", 1), Sla("b", 1, "ચકાસણી"));
        Assert.DoesNotContain(PolicyCheck.Validate(pm, Defaults, 30), i => i.Code == "P-03");
        var issues = PolicyCheck.Validate(pm, Defaults with { GujaratiNames = true }, 30);
        Assert.Single(issues, i => i.Code == "P-03");
        Assert.Equal("a", issues.Single(i => i.Code == "P-03").ElementId);
    }

    [Fact]
    public void TooManyStepsFails() =>
        Assert.Contains(PolicyCheck.Validate(Line(Sla("a", 1), Sla("b", 1), Sla("c", 1)), Defaults, 4), i => i.Code == "P-01");

    [Theory]
    [InlineData(new double[0], null)]
    [InlineData(new[] { 3.0 }, 3.0)]
    [InlineData(new[] { 4.0, 1.0, 2.0 }, 2.0)]
    [InlineData(new[] { 1.0, 2.0, 3.0, 4.0 }, 2.5)]
    public void Median(double[] values, double? expected) => Assert.Equal(expected, InsightsService.Median(values));
}
