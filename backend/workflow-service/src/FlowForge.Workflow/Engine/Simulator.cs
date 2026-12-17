using FlowForge.Workflow.Model;

namespace FlowForge.Workflow.Engine;

/// <summary>Outcome of a test run: each case's path, and which steps no case reached.</summary>
public sealed record SimulationResult(string Status, int StepsTotal, int StepsCovered, IReadOnlyList<string> NotReached,
                                      IReadOnlyList<SimulationResult.CaseResult> Cases, string RanAt, string RanBy)
{
    public sealed record CaseResult(string Name, IReadOnlyDictionary<string, object?> Variables, IReadOnlyList<PathStep> Path,
                                    string? EndedAt, bool Passed, string Message);

    public sealed record PathStep(string StepId, string Name, string? Role);
}

/// <summary>
/// Runs the derived test cases through the same executor live applications use (FR-006), entirely in memory:
/// nothing is stored except the result. A step seen twice means a loop (e.g. sent back for corrections); from then
/// on the case behaves like the main path so the application can move on.
/// </summary>
public static class Simulator
{
    private const int MaxTasks = 30;

    public static SimulationResult Run(ProcessModel pm, string user, DateTimeOffset now)
    {
        var baseline = TestCases.Baseline(pm);
        var reached = new HashSet<string>();
        var results = new List<SimulationResult.CaseResult>();
        foreach (var tc in TestCases.Derive(pm))
            results.Add(RunCase(pm, tc, baseline, reached));

        var notReached = pm.StepList.Where(s => !reached.Contains(s.Id)).Select(s => s.NameEn).ToList();
        var passed = results.All(r => r.Passed);
        return new SimulationResult(passed ? "PASSED" : "FAILED", pm.StepList.Count, pm.StepList.Count - notReached.Count,
            notReached, results, now.ToString("o"), user);
    }

    private static SimulationResult.CaseResult RunCase(ProcessModel pm, TestCases.TestCase tc, Dictionary<string, object?> baseline,
                                                       HashSet<string> reached)
    {
        var vars = new Dictionary<string, object?>(tc.Variables);
        var path = new List<SimulationResult.PathStep>();
        var visits = new Dictionary<string, int>();
        var outcome = Executor.Start(pm, vars);
        for (var i = 0; ; i++)
        {
            reached.UnionWith(outcome.Passed);
            if (outcome.Problem is not null)
                return Fail(tc, path, outcome.Problem);
            if (outcome.EndedAt is not null)
                return new SimulationResult.CaseResult(tc.Name, tc.Variables, path, outcome.EndedAt.NameEn, true,
                    $"Finished at \"{outcome.EndedAt.NameEn}\"");
            if (i >= MaxTasks)
                return Fail(tc, path, $"The application did not finish within {MaxTasks} steps (endless loop?).");

            var task = outcome.WaitingAt!;
            path.Add(new SimulationResult.PathStep(task.Id, task.NameEn, task.Role));
            visits[task.Id] = visits.GetValueOrDefault(task.Id) + 1;
            if (visits[task.Id] > 1)
                foreach (var (k, v) in baseline) vars[k] = v;
            outcome = Executor.From(pm, task.Id, vars);
        }
    }

    private static SimulationResult.CaseResult Fail(TestCases.TestCase tc, List<SimulationResult.PathStep> path, string message) =>
        new(tc.Name, tc.Variables, path, null, false, message);
}
