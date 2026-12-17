using FlowForge.Api.Ai;
using FlowForge.Api.Common;
using FlowForge.Api.Data;
using FlowForge.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// Generated credentials (one file per key, e.g. db_password) from the internal secrets volume, never from git.
// Locally, use user secrets instead: dotnet user-secrets set db_password <value>
builder.Configuration.AddKeyPerFile("/run/ff-secrets", optional: true, reloadOnChange: false);

builder.Services
    .AddControllers()
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.PropertyNamingPolicy = Json.Options.PropertyNamingPolicy;
        o.JsonSerializerOptions.DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never;
    })
    // Same error shape as every other failure: { "message": "..." }.
    .ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = _ =>
        new BadRequestObjectResult(new { message = "The request is not valid. Check the fields and try again." }));

// Used by the error middleware when it writes { "message": "..." }.
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.PropertyNamingPolicy = Json.Options.PropertyNamingPolicy);
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

DbSetup.ConfigureDapper();
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(DbSetup.ConnectionString(builder.Configuration)));
builder.Services.AddSingleton(TimeProvider.System);

var aiUrl = builder.Configuration["AI_SERVICE_URL"] ?? "http://ai-service:8000";
builder.Services.AddHttpClient<AiClient>(c => { c.BaseAddress = new Uri(aiUrl); c.Timeout = TimeSpan.FromSeconds(130); }); // each call also waits at most the admin's "Wait for a reply"
builder.Services.AddHttpClient("ai-health", c => { c.BaseAddress = new Uri(aiUrl); c.Timeout = TimeSpan.FromSeconds(3); });

builder.Services.AddScoped<VersionService>();
builder.Services.AddScoped<LifecycleService>();
builder.Services.AddScoped<ApplicationService>();
builder.Services.AddScoped<InsightsService>();
builder.Services.AddScoped<AdminService>();
builder.Services.AddSingleton<UserDirectory>();
builder.Services.AddFlowForgeAuth(builder.Configuration, builder.Environment);
builder.Services.AddHealthChecks();

var app = builder.Build();

await Migrator.RunAsync(app.Services.GetRequiredService<NpgsqlDataSource>(), app.Logger);
if (Auth.Mode(app.Configuration) == AuthMode.Local)
{
    app.Logger.LogWarning("AUTH_MODE=Local: people sign in without a password. For local development only.");
    await LocalSeed.RunAsync(app.Services.GetRequiredService<NpgsqlDataSource>(), app.Logger);
}

app.UseMiddleware<ErrorMiddleware>();
app.Use(ClientAddress.Middleware);

if (app.Environment.IsDevelopment())
{
    // API description at /openapi/v1.json, for local development only.
    app.UseSwagger(o => o.RouteTemplate = "openapi/{documentName}.json");
}

app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapControllers();

app.Run();
