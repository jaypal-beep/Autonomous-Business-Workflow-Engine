using FlowForge.Workflow.Model;

namespace FlowForge.Workflow.Engine;

/// <summary>
/// Runs a Process Model. From a step, follows connections until the application waits at a task (someone must act)
/// or reaches an end. Services pass straight through; decisions take the first connection whose rule holds, else
/// the connection without a rule. One token at a time: Process Models have no parallel branches.
/// Pure: storage is the caller's job, so the same code drives test runs (in memory) and live applications (database).
/// </summary>
public static class Executor
{
    /// <summary>Where the application now waits: a user task, an end, or a stop with a reason.</summary>
    public sealed record Outcome(Step? WaitingAt, Step? EndedAt, IReadOnlyList<string> Passed, string? Problem);

    private const int MaxHops = 200;

    /// <summary>Start: moves from the start step to the first task or end.</summary>
    public static Outcome Start(ProcessModel pm, IReadOnlyDictionary<string, object?> vars)
    {
        var start = pm.StepList.FirstOrDefault(s => s.Type == StepType.Start);
        return start is null ? new Outcome(null, null, [], "The workflow has no start.") : From(pm, start.Id, vars);
    }

    /// <summary>After a step is done: follows its outgoing connection(s).</summary>
    public static Outcome From(ProcessModel pm, string stepId, IReadOnlyDictionary<string, object?> vars)
    {
        var passed = new List<string> { stepId };
        var current = stepId;
        for (var hop = 0; hop < MaxHops; hop++)
        {
            var step = pm.FindStep(current);
            if (step is null) return new Outcome(null, null, passed, $"Unknown step \"{current}\".");
            var next = Next(pm, step, vars, out var problem);
            if (next is null) return new Outcome(null, null, passed, problem);
            passed.Add(next.Id);
            switch (next.Type)
            {
                case StepType.UserTask: return new Outcome(next, null, passed, null);
                case StepType.End: return new Outcome(null, next, passed, null);
                default: current = next.Id; break; // service tasks and decisions pass straight through
            }
        }
        return new Outcome(null, null, passed, "The workflow keeps looping without reaching a task or an end.");
    }

    private static Step? Next(ProcessModel pm, Step step, IReadOnlyDictionary<string, object?> vars, out string? problem)
    {
        problem = null;
        var outs = pm.FlowList.Where(f => f.Source == step.Id).ToList();
        if (outs.Count == 0)
        {
            problem = $"\"{step.NameEn}\" has no next step.";
            return null;
        }
        Flow? chosen;
        if (step.Type == StepType.Decision)
        {
            chosen = outs.FirstOrDefault(f => !string.IsNullOrWhiteSpace(f.Condition) && Conditions.Evaluate(f.Condition, vars))
                     ?? outs.FirstOrDefault(f => string.IsNullOrWhiteSpace(f.Condition));
            if (chosen is null)
            {
                problem = $"No rule of \"{step.NameEn}\" matched, and it has no 'otherwise' outcome.";
                return null;
            }
        }
        else
        {
            chosen = outs[0];
        }
        var target = pm.FindStep(chosen.Target);
        if (target is null) problem = $"\"{step.NameEn}\" leads to an unknown step.";
        return target;
    }
}
