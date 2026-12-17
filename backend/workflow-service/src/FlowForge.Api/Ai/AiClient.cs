using System.Net.Http.Json;
using System.Text.Json.Serialization;
using FlowForge.Api.Data;
using FlowForge.Api.Model;
using FlowForge.Api.Services;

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
        [property: JsonPropertyName("notes")] IReadOnlyList<string>? Notes,
        [property: JsonPropertyName("tokens")] int? Tokens = null);

    private sealed record Call(
        [property: JsonPropertyName("description")] string Description,
        [property: JsonPropertyName("language")] string Language,
        [property: JsonPropertyName("roles")] IReadOnlyList<string> Roles,
        [property: JsonPropertyName("current_model")] ProcessModel? CurrentModel,
        [property: JsonPropertyName("llm_model")] string? LlmModel,
        [property: JsonPropertyName("temperature")] double? Temperature);

    /// <summary>prefs: the admin's AI settings (model, temperature, how long to wait).</summary>
    public Task<GenerateResult> GenerateAsync(string description, string language, IReadOnlyList<string> roles, AiPrefs prefs, CancellationToken ct) =>
        SendAsync(new Call(description, language, roles, null, prefs.Model, prefs.Temperature), prefs.TimeoutSec, ct);

    /// <summary>Chat refinement: the AI edits the current model and keeps the step ids it does not change.</summary>
    public Task<GenerateResult> RefineAsync(string message, string language, IReadOnlyList<string> roles, ProcessModel current, AiPrefs prefs,
                                            CancellationToken ct) =>
        SendAsync(new Call(message, language, roles, current, prefs.Model, prefs.Temperature), prefs.TimeoutSec, ct);

    private async Task<GenerateResult> SendAsync(Call body, int timeoutSec, CancellationToken ct)
    {
        HttpResponseMessage res;
        using var wait = CancellationTokenSource.CreateLinkedTokenSource(ct);
        wait.CancelAfter(TimeSpan.FromSeconds(timeoutSec));
        try
        {
            res = await http.PostAsJsonAsync("/v1/generate", body, Outgoing, wait.Token);
        }
        catch (Exception e) when (e is HttpRequestException || (e is TaskCanceledException or OperationCanceledException && !ct.IsCancellationRequested))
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
