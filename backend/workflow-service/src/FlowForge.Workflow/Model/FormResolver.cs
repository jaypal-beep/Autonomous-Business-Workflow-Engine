namespace FlowForge.Workflow.Model;

/// <summary>
/// The form a task shows: the step's own fields, plus any value the very next decision needs that no form in the
/// workflow collects (e.g. the clerk's "Documents complete?" yes/no). Without it, that rule could never be met.
/// </summary>
public static class FormResolver
{
    public static List<FormField> FieldsFor(ProcessModel pm, string stepId)
    {
        var step = pm.FindStep(stepId);
        if (step is null) return [];
        var fields = new List<FormField>(step.FormList);
        var collected = pm.StepList.SelectMany(s => s.FormList).Select(f => f.Key).ToHashSet();
        var added = new HashSet<string>();
        foreach (var decision in NextDecisions(pm, stepId, []))
        {
            var varsInDecision = pm.FlowList.Where(f => f.Source == decision).SelectMany(f => Conditions.Parse(f.Condition))
                .Select(c => c.Variable).Distinct().Count();
            foreach (var f in pm.FlowList.Where(f => f.Source == decision))
            {
                foreach (var c in Conditions.Parse(f.Condition))
                {
                    if (collected.Contains(c.Variable) || !added.Add(c.Variable)) continue;
                    var type = c.Type switch
                    {
                        Conditions.ValueType.Boolean => "boolean",
                        Conditions.ValueType.Number => "number",
                        _ => "text",
                    };
                    var label = varsInDecision == 1 ? pm.FindStep(decision)?.NameEn ?? TestCases.Humanise(c.Variable) : TestCases.Humanise(c.Variable);
                    fields.Add(new FormField(c.Variable, label, null, type, true));
                }
            }
        }
        return fields;
    }

    /// <summary>Decisions reached from a step without passing through another task (decisions can chain).</summary>
    private static List<string> NextDecisions(ProcessModel pm, string from, HashSet<string> seen)
    {
        var list = new List<string>();
        foreach (var f in pm.FlowList.Where(f => f.Source == from))
        {
            if (!seen.Add(f.Target)) continue;
            var d = pm.FindStep(f.Target);
            if (d?.Type != StepType.Decision) continue;
            list.Add(d.Id);
            list.AddRange(NextDecisions(pm, d.Id, seen));
        }
        return list;
    }
}
