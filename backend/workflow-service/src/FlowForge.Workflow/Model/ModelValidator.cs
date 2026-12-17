using System.Text.RegularExpressions;

namespace FlowForge.Workflow.Model;

/// <summary>Structural checks (SRS FR-004, V-01..V-12). Messages are written for process owners.</summary>
public static partial class ModelValidator
{
    [GeneratedRegex("^[A-Za-z][A-Za-z0-9_]{0,63}$")]
    private static partial Regex Id();

    public static bool IsValidId(string? id) => id is not null && Id().IsMatch(id);

    public static List<Issue> Validate(ProcessModel pm, IReadOnlyCollection<string> knownRoles)
    {
        var issues = new List<Issue>();
        if (!IsValidId(pm.Key))
            issues.Add(Issue.Error("V-01", null, "The workflow needs a short name made of letters, numbers or _."));

        var steps = new Dictionary<string, Step>();
        foreach (var s in pm.StepList)
        {
            if (!IsValidId(s.Id))
                issues.Add(Issue.Error("V-02", s.Id, $"Step \"{s.NameEn}\" has an invalid id."));
            else if (!steps.TryAdd(s.Id, s))
                issues.Add(Issue.Error("V-02", s.Id, $"Two steps share the id \"{s.Id}\"."));
            if (s.Type == StepType.UserTask)
            {
                if (string.IsNullOrWhiteSpace(s.Role))
                    issues.Add(Issue.Error("V-07", s.Id, $"\"{s.NameEn}\" has nobody assigned. Choose who does this step."));
                else if (knownRoles.Count > 0 && !knownRoles.Contains(s.Role))
                    issues.Add(Issue.Error("V-08", s.Id, $"Role \"{s.Role}\" does not exist in this department."));
                if (s.SlaDays is null)
                    issues.Add(Issue.Warning("V-09", s.Id, $"\"{s.NameEn}\" has no time limit."));
            }
        }

        var starts = steps.Values.Count(s => s.Type == StepType.Start);
        if (starts != 1) issues.Add(Issue.Error("V-04", null, $"A workflow needs exactly one start (found {starts})."));
        if (!steps.Values.Any(s => s.Type == StepType.End)) issues.Add(Issue.Error("V-04", null, "A workflow needs at least one end."));

        var outs = new Dictionary<string, List<Flow>>();
        var ins = new Dictionary<string, List<Flow>>();
        foreach (var f in pm.FlowList)
        {
            var ok = true;
            if (!steps.ContainsKey(f.Source)) { issues.Add(Issue.Error("V-05", f.Source, $"A connection starts at unknown step \"{f.Source}\".")); ok = false; }
            if (!steps.ContainsKey(f.Target)) { issues.Add(Issue.Error("V-05", f.Target, $"A connection goes to unknown step \"{f.Target}\".")); ok = false; }
            if (!string.IsNullOrWhiteSpace(f.Condition) && !Conditions.IsSafe(f.Condition))
                issues.Add(Issue.Error("V-11", f.Source, $"Condition \"{f.Condition}\" is not a simple comparison."));
            if (!ok) continue;
            Add(outs, f.Source, f);
            Add(ins, f.Target, f);
        }

        foreach (var s in steps.Values)
        {
            var o = outs.GetValueOrDefault(s.Id) ?? [];
            var i = ins.GetValueOrDefault(s.Id) ?? [];
            if (s.Type != StepType.End && o.Count == 0) issues.Add(Issue.Error("V-06", s.Id, $"\"{s.NameEn}\" has no next step."));
            if (s.Type == StepType.End && o.Count > 0) issues.Add(Issue.Error("V-06", s.Id, $"End \"{s.NameEn}\" cannot lead anywhere."));
            if (s.Type != StepType.Start && i.Count == 0) issues.Add(Issue.Error("V-06", s.Id, $"Nothing leads to \"{s.NameEn}\"."));
            if (s.Type == StepType.Start && i.Count > 0) issues.Add(Issue.Error("V-06", s.Id, "Nothing can lead back into the start."));
            if (s.Type == StepType.Decision)
            {
                if (o.Count < 2) issues.Add(Issue.Error("V-10", s.Id, $"Decision \"{s.NameEn}\" needs at least two outcomes."));
                if (o.Count(f => string.IsNullOrWhiteSpace(f.Condition)) > 1)
                    issues.Add(Issue.Error("V-10", s.Id, $"Decision \"{s.NameEn}\" has outcomes without a rule."));
            }
            else if (o.Count > 1)
            {
                issues.Add(Issue.Warning("V-12", s.Id, $"\"{s.NameEn}\" has several next steps. Did you mean a decision?"));
            }
        }

        // Reachability: every step can be reached from the start, and every step can reach an end.
        var start = steps.Values.FirstOrDefault(s => s.Type == StepType.Start);
        if (start is not null)
        {
            var reached = Walk(start.Id, outs, forward: true);
            var canEnd = new HashSet<string>();
            foreach (var e in steps.Values.Where(s => s.Type == StepType.End)) canEnd.UnionWith(Walk(e.Id, ins, forward: false));
            foreach (var s in steps.Values)
            {
                if (!reached.Contains(s.Id) && s.Type != StepType.Start)
                    issues.Add(Issue.Error("V-06", s.Id, $"\"{s.NameEn}\" can never be reached."));
                else if (!canEnd.Contains(s.Id) && s.Type != StepType.End)
                    issues.Add(Issue.Error("V-06", s.Id, $"From \"{s.NameEn}\" the application can never finish."));
            }
        }
        return issues;
    }

    public static bool HasErrors(IEnumerable<Issue> issues) => issues.Any(i => i.Severity == Severity.Error);

    private static void Add(Dictionary<string, List<Flow>> map, string key, Flow f)
    {
        if (!map.TryGetValue(key, out var list)) map[key] = list = [];
        list.Add(f);
    }

    private static HashSet<string> Walk(string from, Dictionary<string, List<Flow>> edges, bool forward)
    {
        var seen = new HashSet<string>();
        var todo = new Stack<string>([from]);
        while (todo.Count > 0)
        {
            var id = todo.Pop();
            if (!seen.Add(id)) continue;
            foreach (var f in edges.GetValueOrDefault(id) ?? []) todo.Push(forward ? f.Target : f.Source);
        }
        return seen;
    }
}
