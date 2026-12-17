using FlowForge.Api.Model;

namespace FlowForge.Api.Common;

/// <summary>Checks on request values. Each failure becomes a 400 with a plain-language message.</summary>
public static class Input
{
    public static string Key(string key) =>
        ModelValidator.IsValidId(key) ? key : throw new BadRequestException("That workflow name is not valid.");

    public static string Lang(string? language) => language switch
    {
        null or "" or "en" => "en",
        "gu" => "gu",
        _ => throw new BadRequestException("Language must be en or gu."),
    };

    public static string? Limit(string? text, int max) =>
        text is not null && text.Length > max ? throw new BadRequestException($"Keep comments under {max} characters.") : text;
}
