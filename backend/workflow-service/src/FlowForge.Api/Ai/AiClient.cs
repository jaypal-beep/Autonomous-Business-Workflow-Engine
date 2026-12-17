using System.Net.Http.Json;
using System.Text.Json.Serialization;
using FlowForge.Api.Data;
using FlowForge.Api.Model;

namespace FlowForge.Api.Ai;

public sealed class AiUnavailableException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>Calls the internal AI service. The AI only ever returns a Process Model, never anything executable.</summary>
public sealed class AiClient(HttpClient http)
{
    /// <summary>Nulls are left out: the AI service's schema treats a missing value as its default, but rejects null.</summary>
    private static readonly System.Text.Json.JsonSerializerOptions Outgoing = new(Json.Options)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public sealed record GenerateResult(
        [property: JsonPropertyName("model")] ProcessModel Model,
        [property: JsonPropertyName("source")] string Source,
        [property: JsonPropertyName("notes")] IReadOnlyList<string>? Notes);

    private sealed record Call(
        [property: JsonPropertyName("description")] string Description,
        [property: JsonPropertyName("language")] string Language,
        [property: JsonPropertyName("roles")] IReadOnlyList<string> Roles,
        [property: JsonPropertyName("current_model")] ProcessModel? CurrentModel,
        [property: JsonPropertyName("llm_model")] string? LlmModel);

    /// <summary>llmModel: the model the admin chose (one of <c>Settings.Models</c>); null keeps the AI service's default.</summary>
    public Task<GenerateResult> GenerateAsync(string description, string language, IReadOnlyList<string> roles, string? llmModel, CancellationToken ct) =>
        SendAsync(new Call(description, language, roles, null, llmModel), ct);

    /// <summary>Chat refinement: the AI edits the current model and keeps the step ids it does not change.</summary>
    public Task<GenerateResult> RefineAsync(string message, string language, IReadOnlyList<string> roles, ProcessModel current, string? llmModel,
                                            CancellationToken ct) =>
        SendAsync(new Call(message, language, roles, current, llmModel), ct);

    private async Task<GenerateResult> SendAsync(Call body, CancellationToken ct)
    {
        HttpResponseMessage res;
        try
        {
            res = await http.PostAsJsonAsync("/v1/generate", body, Outgoing, ct);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
        {
            throw new AiUnavailableException("The AI assistant is not available right now. Your text is kept; please try again.", e);
        }
        if (!res.IsSuccessStatusCode)
        {
            var detail = await res.Content.ReadAsStringAsync(ct);
            throw new AiUnavailableException((int)res.StatusCode == 502
                ? "The AI assistant could not produce a workflow. Please rephrase or try again."
                : "The AI assistant is not available right now. Your text is kept; please try again.",
                new HttpRequestException($"{(int)res.StatusCode}: {detail}"));
        }
        return await res.Content.ReadFromJsonAsync<GenerateResult>(Json.Options, ct)
               ?? throw new AiUnavailableException("The AI assistant returned an empty answer. Please try again.");
    }
}
