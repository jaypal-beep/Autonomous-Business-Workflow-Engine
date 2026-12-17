using FlowForge.Workflow.Data;
using FlowForge.Workflow.Model;

namespace FlowForge.Workflow.Tests;

internal static class Fixtures
{
    public static readonly string[] Roles =
        ["APPLICANT", "CLERK", "HEALTH_INSPECTOR", "SECTION_OFFICER", "DEPUTY_COMMISSIONER", "FIRE_OFFICER"];

    public static ProcessModel Load(string name) =>
        Json.Read<ProcessModel>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", name + ".json")));

    public static ProcessModel FireNoc => Load("trade-licence-fire-noc");

    public static ProcessModel Forms => Load("trade-licence-forms");

    public static ProcessModel Model(Step[] steps, Flow[] flows) => new("t", "Test", null, steps, flows);

    public static Step Task(string id, string role = "CLERK") => new(id, StepType.UserTask, id, Role: role, SlaDays: 1);
}
