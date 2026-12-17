using System.Text.Json.Serialization;
using FlowForge.Api.Engine;
using FlowForge.Api.Model;

namespace FlowForge.Api.Services;

// API shapes (camelCase JSON). The web app depends on these names.

public sealed record ApprovalView(long Id, string Status, string Maker, string? Checker, string? MakerComment,
                                  string? CheckerComment, DateTime SubmittedAt, DateTime? DecidedAt);

public sealed record VersionView(string ProcessKey, string ProcessName, int Version, string Status, string Source,
                                 IReadOnlyList<string> Notes, IReadOnlyList<Issue> Issues, ProcessModel Model, string? BpmnXml,
                                 IReadOnlyList<ModelDiff.Change> Changes, int? LiveVersion, ApprovalView? Approval,
                                 SimulationResult? TestRun, string? Author, DateTime? CreatedAt);

public sealed record VersionRow(int Number, string Cause, string Status, string Author, DateTime CreatedAt);

public sealed record Turn(string Role, string Text, int? Version, DateTime At);

/// <summary>Process list row. Snake-case names kept from the first API so the web app is unchanged.</summary>
public sealed record ProcessRow(
    [property: JsonPropertyName("key")] string Key,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("updated_at")] DateTime UpdatedAt,
    [property: JsonPropertyName("latest_version")] int? LatestVersion,
    [property: JsonPropertyName("live_version")] int? LiveVersion,
    [property: JsonPropertyName("owner")] string? Owner,
    [property: JsonPropertyName("last_deployed_at")] DateTime? LastDeployedAt);

public sealed record ApprovalItem(long Id, string ProcessKey, string ProcessName, int Version, string Maker,
                                  string? MakerComment, DateTime SubmittedAt, string? TestStatus);

public sealed record LiveInfo(string ProcessKey, int Version, string DeployedBy);

public sealed record LiveService(string Key, string Name, string? NameGu, int Version);

public sealed record Started(Guid ApplicationId, string Reference);

public sealed record TaskItem(Guid Id, string StepId, string Name, string? Role, string ProcessKey, string ProcessName,
                              string Reference, DateTime CreatedAt, DateTime? DueAt, bool Overdue, string? Assignee);

public sealed record DataItem(string Key, string Label, object? Value);

public sealed record TaskDetail(TaskItem Task, IReadOnlyList<FormField> Fields, IReadOnlyList<DataItem> Application);

public sealed record ApplicationItem(Guid Id, string Reference, string ProcessName, DateTime StartedAt, bool Finished,
                                     string Where, DateTime? EndedAt);

/// <summary>Tracker step. Status: done | now | next.</summary>
public sealed record TrackStep(string Id, string Name, string? NameGu, string? Role, string Status, DateTime? At, string? By);

public sealed record HistoryLine(DateTime At, string Who, string Text);

public sealed record ApplicationDetail(Guid Id, string Reference, string ProcessName, DateTime StartedAt, bool Finished, DateTime? EndedAt,
                                       IReadOnlyList<TrackStep> Steps, IReadOnlyList<HistoryLine> History);
