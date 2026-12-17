using System.Text.Json.Serialization;

namespace FlowForge.Workflow.Model;

/// <summary>Plain-language list of what changed between two versions (FR-005 "show me what changed").</summary>
public static class ModelDiff
{
    [JsonConverter(typeof(JsonStringEnumConverter<ChangeKind>))]
    public enum ChangeKind
    {
        [JsonStringEnumMemberName("ADDED")] Added,
        [JsonStringEnumMemberName("REMOVED")] Removed,
        [JsonStringEnumMemberName("CHANGED")] Changed,
    }

    public sealed record Change(ChangeKind Kind, string? StepId, string Text);

    public static List<Change> Compare(ProcessModel? before, ProcessModel? after)
    {
        var list = new List<Change>();
        if (before is null || after is null) return list;
        var a = before.StepList.GroupBy(s => s.Id).ToDictionary(g => g.Key, g => g.First());
        var b = after.StepList.GroupBy(s => s.Id).ToDictionary(g => g.Key, g => g.First());
        foreach (var s in b.Values)
        {
            if (!a.TryGetValue(s.Id, out var old))
            {
                list.Add(new Change(ChangeKind.Added, s.Id, $"Added \"{s.NameEn}\"" + (s.Role is null ? "" : $" ({Roles.Label(s.Role)})")));
                continue;
            }
            if (old.NameEn != s.NameEn) list.Add(new Change(ChangeKind.Changed, s.Id, $"Renamed \"{old.NameEn}\" to \"{s.NameEn}\""));
            if (old.Role != s.Role) list.Add(new Change(ChangeKind.Changed, s.Id, $"\"{s.NameEn}\" is now done by {Roles.Label(s.Role)}"));
            if (old.SlaDays != s.SlaDays)
                list.Add(new Change(ChangeKind.Changed, s.Id, $"\"{s.NameEn}\" time limit: {Days(old.SlaDays)} → {Days(s.SlaDays)}"));
            if (!old.FormList.Select(f => f.Key).SequenceEqual(s.FormList.Select(f => f.Key)))
                list.Add(new Change(ChangeKind.Changed, s.Id, $"\"{s.NameEn}\" form fields changed"));
        }
        foreach (var s in a.Values.Where(s => !b.ContainsKey(s.Id)))
            list.Add(new Change(ChangeKind.Removed, s.Id, $"Removed \"{s.NameEn}\""));

        var fa = before.FlowList.Select(FlowKey).ToHashSet();
        var fb = after.FlowList.Select(FlowKey).ToHashSet();
        var added = fb.Count(f => !fa.Contains(f));
        var removed = fa.Count(f => !fb.Contains(f));
        if (added + removed > 0 && list.Count == 0)
            list.Add(new Change(ChangeKind.Changed, null, $"Connections or rules changed ({added} new, {removed} removed)"));
        return list;
    }

    private static string FlowKey(Flow f) => $"{f.Source}→{f.Target}|{f.Condition}";

    private static string Days(int? d) => d is null or 0 ? "none" : d == 1 ? "1 day" : $"{d} days";
}
