using System.Security.Claims;
using FlowForge.Workflow.Api;
using FlowForge.Workflow.Engine;
using FlowForge.Workflow.Model;
using FlowForge.Workflow.Services;
using Xunit;

namespace FlowForge.Workflow.Tests;

public class ExecutorTests
{
    [Fact]
    public void BigShopGoesThroughFireNoc()
    {
        var pm = Fixtures.FireNoc;
        var vars = new Dictionary<string, object?> { ["docsComplete"] = true, ["shopArea"] = 800L };
        var o = Executor.Start(pm, vars);
        Assert.Equal("apply", o.WaitingAt?.Id);
        Assert.Equal("scrutiny", Executor.From(pm, "apply", vars).WaitingAt?.Id);
        Assert.Equal("inspect", Executor.From(pm, "scrutiny", vars).WaitingAt?.Id);
        Assert.Equal("fireNoc", Executor.From(pm, "inspect", vars).WaitingAt?.Id);
        Assert.Equal("issued", Executor.From(pm, "approve", vars).EndedAt?.Id);
    }

    [Fact]
    public void SmallShopSkipsFireNocAndIncompleteDocsGoBack()
    {
        var pm = Fixtures.FireNoc;
        Assert.Equal("approve", Executor.From(pm, "inspect", new Dictionary<string, object?> { ["shopArea"] = 200L }).WaitingAt?.Id);
        Assert.Equal("apply", Executor.From(pm, "scrutiny", new Dictionary<string, object?> { ["docsComplete"] = false }).WaitingAt?.Id);
    }

    [Fact]
    public void DecisionWithoutMatchStopsWithAReason()
    {
        var pm = Fixtures.Model(
            [new("s", StepType.Start, "Start"), new("d", StepType.Decision, "Check"), Fixtures.Task("a"), new("e", StepType.End, "End")],
            [new("s", "d"), new("d", "a", "x > 1"), new("d", "e", "x < 0"), new("a", "e")]);
        var o = Executor.Start(pm, new Dictionary<string, object?>());
        Assert.Null(o.WaitingAt);
        Assert.Contains("No rule of \"Check\" matched", o.Problem);
    }
}

public class SimulatorTests
{
    [Fact]
    public void TradeLicencePassesAndReachesEveryStep()
    {
        var r = Simulator.Run(Fixtures.FireNoc, "owner", DateTimeOffset.UnixEpoch);
        Assert.Equal("PASSED", r.Status);
        Assert.Empty(r.NotReached);
        Assert.Equal(3, r.Cases.Count); // main path, docs incomplete, small shop
        Assert.Equal(new[] { "apply", "scrutiny", "inspect", "fireNoc", "approve" }, r.Cases[0].Path.Select(p => p.StepId));
        Assert.DoesNotContain(r.Cases.Single(c => c.Name.StartsWith("Shop area")).Path, p => p.StepId == "fireNoc");
        Assert.Contains("Finished at \"Licence issued\"", r.Cases[1].Message);
    }

    [Fact]
    public void WorkflowThatCanNeverFinishFails()
    {
        // Every outcome of "Check" leads back to the clerk, so no case can reach the end.
        var pm = Fixtures.Model(
            [new("s", StepType.Start, "Start"), Fixtures.Task("a"), new("d", StepType.Decision, "Check"), new("e", StepType.End, "End")],
            [new("s", "a"), new("a", "d"), new("d", "a", "ok == true"), new("d", "a")]);
        var r = Simulator.Run(pm, "owner", DateTimeOffset.UnixEpoch);
        Assert.Equal("FAILED", r.Status);
        Assert.All(r.Cases, c => Assert.False(c.Passed));
        Assert.Contains("End", r.NotReached);
    }
}

public class RuleTests
{
    [Fact]
    public void FormValuesAreCheckedAgainstTheFieldType()
    {
        var num = new FormField("shopArea", "Shop area", null, "number", true);
        Assert.Equal(650L, ApplicationService.Coerce(num, "650"));
        Assert.Equal(12.5, ApplicationService.Coerce(num, 12.5));
        Assert.Null(ApplicationService.Coerce(num, " "));
        Assert.Throws<BadRequestException>(() => ApplicationService.Coerce(num, "big"));
        var yes = new FormField("ok", "OK", null, "boolean", true);
        Assert.Equal(true, ApplicationService.Coerce(yes, "yes"));
        Assert.Equal(false, ApplicationService.Coerce(yes, false));
        var date = new FormField("d", "Date", null, "date", false);
        Assert.Throws<BadRequestException>(() => ApplicationService.Coerce(date, "31/12/2026"));
    }

    [Fact]
    public void KeycloakRolesAndGroupsBecomeClaims()
    {
        var id = new ClaimsIdentity(
            [
                new Claim("preferred_username", "clerk1"),
                new Claim("realm_access", """{"roles":["PARTICIPANT","offline_access"]}""", "JSON"),
                new Claim("groups", "/CLERK"),
            ], "test", "preferred_username", Auth.RoleClaim);
        var user = new ClaimsPrincipal(id);
        Auth.AddRolesAndGroups(user);
        Assert.True(user.IsInRole("PARTICIPANT"));
        Assert.Equal(new[] { "CLERK" }, user.Groups());
        Assert.Equal("clerk1", user.UserName());
    }

    [Fact]
    public void AssistantSummarisesChanges()
    {
        Assert.Equal("No changes were needed.", VersionService.Summary([]));
        var s = VersionService.Summary([new ModelDiff.Change(ModelDiff.ChangeKind.Added, "pay", "Added \"Pay fee\" (Applicant)")]);
        Assert.Equal("Done. Added \"Pay fee\" (Applicant).", s);
    }
}
