using FlowForge.Api.Common;
using FlowForge.Api.Contracts;
using FlowForge.Api.Engine;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FlowForge.Api.Controllers;

/// <summary>Workflows: draft with AI, change by chat, versions, test runs, approval and go-live.</summary>
[ApiController]
[Route("api/v1/processes")]
[Authorize(Roles = AppRoles.Readers)]
public sealed class ProcessesController(VersionService versions, LifecycleService lifecycle) : ControllerBase
{
    [HttpGet]
    public Task<List<ProcessRow>> List(CancellationToken ct) => versions.ListAsync(ct);

    [HttpPost("generate")]
    [Authorize(Roles = AppRoles.Owner)]
    public Task<VersionView> Generate(GenerateRequest req, CancellationToken ct)
    {
        var description = req.Description?.Trim() ?? "";
        if (description.Length is < 10 or > 8000) throw new BadRequestException("Describe the process in 10 to 8000 characters.");
        return versions.GenerateAsync(description, Input.Lang(req.Language), User.UserName(), ct);
    }

    [HttpPost("{key}/refine")]
    [Authorize(Roles = AppRoles.Owner)]
    public Task<VersionView> Refine(string key, RefineRequest req, CancellationToken ct)
    {
        var message = req.Message?.Trim() ?? "";
        if (message.Length is < 3 or > 2000) throw new BadRequestException("Write what to change in 3 to 2000 characters.");
        return versions.RefineAsync(Input.Key(key), message, Input.Lang(req.Language), User.UserName(), ct);
    }

    [HttpGet("{key}/latest")]
    public async Task<ActionResult<VersionView>> Latest(string key, CancellationToken ct)
    {
        var view = await versions.GetAsync(Input.Key(key), null, ct);
        if (view is null) return NotFound(new { message = "That workflow was not found." });
        return view;
    }

    [HttpGet("{key}/versions")]
    public Task<List<VersionRow>> Versions(string key, CancellationToken ct) => versions.VersionsAsync(Input.Key(key), ct);

    [HttpGet("{key}/versions/{number:int}")]
    public async Task<ActionResult<VersionView>> Version(string key, int number, CancellationToken ct)
    {
        var view = await versions.GetAsync(Input.Key(key), number, ct);
        if (view is null) return NotFound(new { message = "That version was not found." });
        return view;
    }

    [HttpPost("{key}/versions/{number:int}/restore")]
    [Authorize(Roles = AppRoles.Owner)]
    public Task<VersionView> Restore(string key, int number, CancellationToken ct) =>
        versions.RestoreAsync(Input.Key(key), number, User.UserName(), ct);

    [HttpPut("{key}/model")]
    [Authorize(Roles = AppRoles.Owner)]
    public Task<VersionView> SaveModel(string key, SaveModelRequest req, CancellationToken ct) =>
        versions.SaveManualAsync(Input.Key(key), req.Model, User.UserName(), ct);

    [HttpGet("{key}/conversation")]
    public Task<List<Turn>> Conversation(string key, CancellationToken ct) => versions.ConversationAsync(Input.Key(key), ct);

    [HttpPost("{key}/test")]
    [Authorize(Roles = AppRoles.Owner)]
    public Task<SimulationResult> Test(string key, CancellationToken ct) => lifecycle.TestAsync(Input.Key(key), User.UserName(), ct);

    [HttpPost("{key}/submit")]
    [Authorize(Roles = AppRoles.Owner)]
    public async Task<IActionResult> Submit(string key, SubmitRequest req, CancellationToken ct)
    {
        await lifecycle.SubmitAsync(Input.Key(key), Input.Limit(req.Comment, 1000), User.UserName(), ct);
        return Ok(new { status = "PENDING_APPROVAL" });
    }

    [HttpPost("{key}/go-live")]
    [Authorize(Roles = AppRoles.Owner)]
    public Task<LiveInfo> GoLive(string key, CancellationToken ct) => lifecycle.GoLiveAsync(Input.Key(key), User.UserName(), ct);
}
