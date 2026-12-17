# FlowForge workflow service (ASP.NET Core, .NET 10 LTS).
# The build stage runs the unit tests: a failing test fails the image build.

FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine AS build
WORKDIR /src
COPY src/FlowForge.Workflow/FlowForge.Workflow.csproj src/FlowForge.Workflow/
COPY tests/FlowForge.Workflow.Tests/FlowForge.Workflow.Tests.csproj tests/FlowForge.Workflow.Tests/
RUN dotnet restore tests/FlowForge.Workflow.Tests/FlowForge.Workflow.Tests.csproj
COPY src/ src/
COPY tests/ tests/
RUN dotnet test tests/FlowForge.Workflow.Tests/FlowForge.Workflow.Tests.csproj -c Release --no-restore \
 && dotnet publish src/FlowForge.Workflow/FlowForge.Workflow.csproj -c Release --no-restore -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine
WORKDIR /app
ENV ASPNETCORE_URLS=http://0.0.0.0:8081 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_NOLOGO=1
COPY --from=build /app .
# Non-root user that ships with the .NET images.
USER app
EXPOSE 8081
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8081/health >/dev/null || exit 1
ENTRYPOINT ["dotnet", "FlowForge.Workflow.dll"]
