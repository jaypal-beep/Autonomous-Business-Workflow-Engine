namespace FlowForge.Workflow.Api;

/// <summary>A rule says no. The message is shown to the user as it is, so it is written in plain language.</summary>
public class AppException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}

/// <summary>Not allowed in the workflow's current state (e.g. sending for approval before a passing test).</summary>
public sealed class ConflictException(string message) : AppException(StatusCodes.Status409Conflict, message);

/// <summary>Signed in, but this action is not theirs to take (e.g. approving their own submission).</summary>
public sealed class ForbiddenException(string message) : AppException(StatusCodes.Status403Forbidden, message);

public sealed class NotFoundException(string message) : AppException(StatusCodes.Status404NotFound, message);

public sealed class BadRequestException(string message) : AppException(StatusCodes.Status400BadRequest, message);

/// <summary>Maps rule exceptions to <c>{ "message": "…" }</c>; anything else is logged and hidden.</summary>
public sealed class ErrorMiddleware(RequestDelegate next, ILogger<ErrorMiddleware> log)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        try
        {
            await next(ctx);
        }
        catch (AppException e) when (!ctx.Response.HasStarted)
        {
            ctx.Response.StatusCode = e.Status;
            await ctx.Response.WriteAsJsonAsync(new { message = e.Message });
        }
        catch (Ai.AiUnavailableException e) when (!ctx.Response.HasStarted)
        {
            log.LogWarning(e, "AI service call failed");
            ctx.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await ctx.Response.WriteAsJsonAsync(new { message = e.Message });
        }
        catch (Exception e) when (!ctx.Response.HasStarted && e is not OperationCanceledException)
        {
            log.LogError(e, "Unhandled error on {Path}", ctx.Request.Path);
            ctx.Response.StatusCode = StatusCodes.Status500InternalServerError;
            await ctx.Response.WriteAsJsonAsync(new { message = "Something went wrong on our side. Please try again." });
        }
    }
}
