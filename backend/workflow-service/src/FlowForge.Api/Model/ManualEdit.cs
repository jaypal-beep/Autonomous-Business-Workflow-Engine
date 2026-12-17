using FlowForge.Api.Common;

namespace FlowForge.Api.Model;

/// <summary>
/// Hard limits for a model edited by hand in the studio. Anything outside them is refused (400); everything else is saved
/// and gets the usual checks, so the owner sees the problems in Checks instead of losing the edit.
/// </summary>
public static class ManualEdit
{
    public static void Check(ProcessModel pm, IReadOnlyCollection<string> knownRoles)
    {
        if ((pm.NameEn?.Trim().Length ?? 0) is < 2 or > 200) throw new BadRequestException("The workflow name must be 2 to 200 characters.");
        var steps = pm.StepList;
        if (steps.Count is < 1 or > 60) throw new BadRequestException("A workflow has 1 to 60 steps.");
        foreach (var s in steps)
        {
            if (s is null) throw new BadRequestException("A step is empty.");
            var name = s.NameEn?.Trim() ?? "";
            if (name.Length is < 2 or > 80) throw new BadRequestException($"Step \"{s.Id}\" needs a name of 2 to 80 characters.");
            if ((s.NameGu?.Length ?? 0) > 120) throw new BadRequestException($"The Gujarati name of \"{name}\" is longer than 120 characters.");
            if (s.SlaDays is < 0 or > 90) throw new BadRequestException($"\"{name}\" has a time limit of {s.SlaDays} days. Use 0 to 90.");
            if (s.Role is not null && !knownRoles.Contains(s.Role)) throw new BadRequestException($"\"{name}\" is given to an unknown role \"{s.Role}\".");
        }
        var ids = steps.Select(s => s.Id).ToHashSet();
        foreach (var f in pm.FlowList)
        {
            if (f is null || !ids.Contains(f.Source) || !ids.Contains(f.Target))
                throw new BadRequestException("A connection points to a step that doesn't exist.");
        }
        if (steps.Count(s => s.Type == StepType.Start) != 1) throw new BadRequestException("A workflow needs exactly one start.");
        if (!steps.Any(s => s.Type == StepType.End)) throw new BadRequestException("A workflow needs at least one end.");
    }
}
