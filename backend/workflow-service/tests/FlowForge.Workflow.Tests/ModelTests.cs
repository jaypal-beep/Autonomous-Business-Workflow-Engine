using System.Xml.Linq;
using FlowForge.Workflow.Model;
using Xunit;

namespace FlowForge.Workflow.Tests;

public class ConditionTests
{
    [Theory]
    [InlineData("shopArea > 500")]
    [InlineData("docsComplete == true && shopArea <= 500")]
    [InlineData("zone == 'commercial' || fee >= 1000.50")]
    public void AcceptsSimpleComparisons(string c) => Assert.True(Conditions.IsSafe(c));

    [Theory]
    [InlineData("${shopArea > 500}")]
    [InlineData("Runtime.exec('x')")]
    [InlineData("a > b")]
    [InlineData("(a > 1)")]
    [InlineData("a > 1;")]
    [InlineData("")]
    public void RejectsAnythingElse(string c) => Assert.False(Conditions.IsSafe(c));

    [Fact]
    public void EvaluatesAndBeforeOr()
    {
        var vars = new Dictionary<string, object?> { ["a"] = 1L, ["b"] = true, ["z"] = "x" };
        Assert.True(Conditions.Evaluate("a == 2 && b == true || z == 'x'", vars));
        Assert.False(Conditions.Evaluate("a == 2 && b == true || z == 'y'", vars));
        Assert.True(Conditions.Evaluate("a < 1.5", vars));
        Assert.False(Conditions.Evaluate("missing > 0", vars));
    }

    [Fact]
    public void PicksValuesOnEitherSideOfTheBoundary()
    {
        var c = Conditions.Parse("shopArea > 500").Single();
        Assert.Equal(501L, c.Pick(true));
        Assert.Equal(500L, c.Pick(false));
        var b = Conditions.Parse("docsComplete == true").Single();
        Assert.Equal(false, b.Pick(false));
    }
}

public class ValidatorTests
{
    [Fact]
    public void FixtureHasNoErrors()
    {
        var issues = ModelValidator.Validate(Fixtures.FireNoc, Fixtures.Roles);
        Assert.False(ModelValidator.HasErrors(issues), string.Join("; ", issues.Select(i => i.Message)));
    }

    [Fact]
    public void FindsMissingRoleUnknownRoleAndUnsafeRule()
    {
        var pm = Fixtures.Model(
            [
                new("s", StepType.Start, "Start"),
                new("a", StepType.UserTask, "A", SlaDays: 1),
                new("b", StepType.UserTask, "B", Role: "WIZARD", SlaDays: 1),
                new("d", StepType.Decision, "D"),
                new("e", StepType.End, "End"),
            ],
            [new("s", "a"), new("a", "b"), new("b", "d"), new("d", "e", "${x}"), new("d", "e")]);
        var codes = ModelValidator.Validate(pm, Fixtures.Roles).Select(i => i.Code).ToHashSet();
        Assert.Contains("V-07", codes);
        Assert.Contains("V-08", codes);
        Assert.Contains("V-11", codes);
    }

    [Fact]
    public void FindsUnreachableStepsAndDeadEnds()
    {
        var pm = Fixtures.Model(
            [new("s", StepType.Start, "Start"), Fixtures.Task("a"), Fixtures.Task("lost"), Fixtures.Task("loop"), new("e", StepType.End, "End")],
            [new("s", "a"), new("a", "e"), new("lost", "e"), new("a", "loop"), new("loop", "loop")]);
        var issues = ModelValidator.Validate(pm, Fixtures.Roles);
        Assert.Contains(issues, i => i.Code == "V-06" && i.ElementId == "lost");
        Assert.Contains(issues, i => i.Code == "V-06" && i.ElementId == "loop" && i.Message.Contains("never finish"));
    }
}

public class BpmnTests
{
    private static readonly XNamespace Bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
    private static readonly XNamespace Di = "http://www.omg.org/spec/DD/20100524/DI";
    private static readonly XNamespace Dc = "http://www.omg.org/spec/DD/20100524/DC";
    private static readonly XNamespace BpmnDi = "http://www.omg.org/spec/BPMN/20100524/DI";

    [Fact]
    public void IsWellFormedAndDeterministic()
    {
        var xml = BpmnGenerator.Generate(Fixtures.FireNoc);
        Assert.Equal(xml, BpmnGenerator.Generate(Fixtures.FireNoc));
        var doc = XDocument.Parse(xml);
        var process = doc.Root!.Element(Bpmn + "process")!;
        Assert.Equal(5, process.Elements(Bpmn + "userTask").Count()); // apply, scrutiny, inspect, fireNoc, approve
        var docsOk = process.Elements(Bpmn + "exclusiveGateway").Single(e => (string?)e.Attribute("id") == "docsOk");
        Assert.Equal("flow_docsOk_2", (string?)docsOk.Attribute("default"));
        Assert.Contains(process.Elements(Bpmn + "sequenceFlow"),
            f => f.Element(Bpmn + "conditionExpression")?.Value == "shopArea > 500");
    }

    [Fact]
    public void EdgeSkippingFireNocIsRoutedAboveIt()
    {
        var doc = XDocument.Parse(BpmnGenerator.Generate(Fixtures.FireNoc));
        var fire = doc.Descendants(BpmnDi + "BPMNShape").Single(s => (string?)s.Attribute("bpmnElement") == "fireNoc").Element(Dc + "Bounds")!;
        var top = (int)fire.Attribute("y")!;
        var edge = doc.Descendants(BpmnDi + "BPMNEdge").Single(e => (string?)e.Attribute("bpmnElement") == "flow_areaCheck_2");
        var ys = edge.Elements(Di + "waypoint").Select(w => (int)w.Attribute("y")!).ToList();
        Assert.True(ys.Min() < top, $"edge min y {ys.Min()} should be above Fire NOC top {top}");
    }

    [Fact]
    public void EscapesNames()
    {
        var xml = BpmnGenerator.Generate(Fixtures.Forms);
        Assert.Contains("Approve licence &amp; fee", xml);
        XDocument.Parse(xml);
    }
}

public class DiffAndFormTests
{
    [Fact]
    public void DescribesChangesInPlainLanguage()
    {
        var before = Fixtures.FireNoc;
        var steps = before.StepList.Where(s => s.Id != "inspect")
            .Select(s => s.Id == "fireNoc" ? s with { SlaDays = 3 } : s)
            .Append(Fixtures.Task("pay", "APPLICANT") with { NameEn = "Pay fee" }).ToList();
        var after = before with { Steps = steps };
        var text = ModelDiff.Compare(before, after).Select(c => c.Text).ToList();
        Assert.Contains("\"Fire NOC\" time limit: 5 days → 3 days", text);
        Assert.Contains("Added \"Pay fee\" (Applicant)", text);
        Assert.Contains("Removed \"Site inspection\"", text);
    }

    [Fact]
    public void ClerkGetsTheDocumentsCompleteQuestion()
    {
        var pm = Fixtures.Forms;
        var scrutiny = FormResolver.FieldsFor(pm, "scrutiny");
        var f = Assert.Single(scrutiny);
        Assert.Equal("docsComplete", f.Key);
        Assert.Equal("boolean", f.Type);
        Assert.Equal("Documents complete?", f.LabelEn);
        // shopArea is already collected on the application form, so the inspector is not asked again.
        Assert.Empty(FormResolver.FieldsFor(pm, "inspect"));
        Assert.Equal(3, FormResolver.FieldsFor(pm, "apply").Count);
    }
}
