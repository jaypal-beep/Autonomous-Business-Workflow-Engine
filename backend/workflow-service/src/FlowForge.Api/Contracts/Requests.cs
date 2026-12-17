using System.Text.Json;

namespace FlowForge.Api.Contracts;

/// <summary>Request bodies. Every field is optional here; the controllers check them and answer with a clear message.</summary>
public sealed record GenerateRequest(string? Description, string? Language);

public sealed record RefineRequest(string? Message, string? Language);

public sealed record SubmitRequest(string? Comment);

public sealed record DecisionRequest(string? Decision, string? Comment);

public sealed record CompleteRequest(Dictionary<string, JsonElement>? Values);

/// <summary>Hand edit from the studio: the whole Process Model (snake_case field names, as everywhere else).</summary>
public sealed record SaveModelRequest(FlowForge.Api.Model.ProcessModel? Model);
