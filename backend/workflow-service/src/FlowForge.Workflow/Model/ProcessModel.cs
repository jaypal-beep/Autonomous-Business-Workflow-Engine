using System.Text.Json.Serialization;

namespace FlowForge.Workflow.Model;

/// <summary>
/// Process Model (PM): the typed description the AI produces (SRS §5.2). Diagrams and the running workflow are
/// derived from it by deterministic code; the AI never writes executable artefacts.
/// </summary>
public sealed record ProcessModel(
    [property: JsonPropertyName("key")] string Key,
    [property: JsonPropertyName("name_en")] string NameEn,
    [property: JsonPropertyName("name_gu")] string? NameGu,
    [property: JsonPropertyName("steps")] IReadOnlyList<Step>? Steps,
    [property: JsonPropertyName("flows")] IReadOnlyList<Flow>? Flows)
{
    [JsonIgnore] public IReadOnlyList<Step> StepList => Steps ?? [];
    [JsonIgnore] public IReadOnlyList<Flow> FlowList => Flows ?? [];

    public Step? FindStep(string id) => StepList.FirstOrDefault(s => s.Id == id);
}

[JsonConverter(typeof(JsonStringEnumConverter<StepType>))]
public enum StepType
{
    [JsonStringEnumMemberName("start")] Start,
    [JsonStringEnumMemberName("userTask")] UserTask,
    [JsonStringEnumMemberName("serviceTask")] ServiceTask,
    [JsonStringEnumMemberName("decision")] Decision,
    [JsonStringEnumMemberName("end")] End,
}

public sealed record Step(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("type")] StepType Type,
    [property: JsonPropertyName("name_en")] string NameEn,
    [property: JsonPropertyName("name_gu")] string? NameGu = null,
    [property: JsonPropertyName("role")] string? Role = null,
    [property: JsonPropertyName("sla_days")] int? SlaDays = null,
    [property: JsonPropertyName("form")] IReadOnlyList<FormField>? Form = null)
{
    [JsonIgnore] public IReadOnlyList<FormField> FormList => Form ?? [];
}

public sealed record FormField(
    [property: JsonPropertyName("key")] string Key,
    [property: JsonPropertyName("label_en")] string LabelEn,
    [property: JsonPropertyName("label_gu")] string? LabelGu,
    [property: JsonPropertyName("type")] string? Type,
    [property: JsonPropertyName("required")] bool Required);

public sealed record Flow(
    [property: JsonPropertyName("source")] string Source,
    [property: JsonPropertyName("target")] string Target,
    [property: JsonPropertyName("condition")] string? Condition = null,
    [property: JsonPropertyName("label")] string? Label = null);

[JsonConverter(typeof(JsonStringEnumConverter<Severity>))]
public enum Severity
{
    [JsonStringEnumMemberName("ERROR")] Error,
    [JsonStringEnumMemberName("WARNING")] Warning,
}

/// <summary>A check result, written for process owners rather than developers.</summary>
public sealed record Issue(string Code, Severity Severity, string? ElementId, string Message)
{
    public static Issue Error(string code, string? element, string message) => new(code, Severity.Error, element, message);
    public static Issue Warning(string code, string? element, string message) => new(code, Severity.Warning, element, message);
}

/// <summary>Role code → readable name, shared by messages and the UI.</summary>
public static class Roles
{
    public const string Applicant = "APPLICANT";

    public static string Label(string? role)
    {
        if (string.IsNullOrEmpty(role)) return "nobody";
        var r = role.Replace('_', ' ').ToLowerInvariant();
        return char.ToUpperInvariant(r[0]) + r[1..];
    }
}
