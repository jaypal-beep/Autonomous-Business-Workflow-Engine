using FlowForge.Workflow.Ai;
using FlowForge.Workflow.Api;
using FlowForge.Workflow.Data;
using FlowForge.Workflow.Services;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// Generated credentials (one file per key, e.g. db_password) from the internal secrets volume, never from git.
builder.Configuration.AddKeyPerFile("/run/ff-secrets", optional: true, reloadOnChange: false);

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = Json.Options.PropertyNamingPolicy;
    o.SerializerOptions.DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never;
});

DbSetup.ConfigureDapper();
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(DbSetup.ConnectionString(builder.Configuration)));
builder.Services.AddSingleton(TimeProvider.System);

var aiUrl = builder.Configuration["AI_SERVICE_URL"] ?? "http://ai-service:8000";
builder.Services.AddHttpClient<AiClient>(c => { c.BaseAddress = new Uri(aiUrl); c.Timeout = TimeSpan.FromSeconds(90); });
builder.Services.AddHttpClient("ai-health", c => { c.BaseAddress = new Uri(aiUrl); c.Timeout = TimeSpan.FromSeconds(3); });

builder.Services.AddScoped<VersionService>();
builder.Services.AddScoped<LifecycleService>();
builder.Services.AddScoped<ApplicationService>();
builder.Services.AddKeycloak(builder.Configuration);
builder.Services.AddHealthChecks();

var app = builder.Build();

await Migrator.RunAsync(app.Services.GetRequiredService<NpgsqlDataSource>(), app.Logger);

app.UseMiddleware<ErrorMiddleware>();
app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapFlowForge();

app.Run();
