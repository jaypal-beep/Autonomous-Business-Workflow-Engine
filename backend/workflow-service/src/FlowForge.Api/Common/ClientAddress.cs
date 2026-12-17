using System.Net;

namespace FlowForge.Api.Common;

/// <summary>
/// The caller's IP for the audit log (FR-013 "who, when, what, version and IP"), kept for the length of the request.
/// Behind a proxy on this machine or the local network (the Angular dev server, nginx), the proxy's
/// X-Forwarded-For is recorded together with the proxy itself, e.g. "172.20.18.40 via 127.0.0.1", so nothing is hidden.
/// </summary>
public static class ClientAddress
{
    private static readonly AsyncLocal<string?> Current = new();

    public static string? Value => Current.Value;

    public static async Task Middleware(HttpContext ctx, RequestDelegate next)
    {
        Current.Value = Describe(ctx);
        try { await next(ctx); }
        finally { Current.Value = null; }
    }

    internal static string? Describe(HttpContext ctx)
    {
        var remote = ctx.Connection.RemoteIpAddress;
        if (remote is null) return null;
        if (remote.IsIPv4MappedToIPv6) remote = remote.MapToIPv4();
        var forwarded = ctx.Request.Headers["X-Forwarded-For"].ToString().Split(',')[0].Trim();
        var text = forwarded.Length > 0 && IsLocal(remote) && IPAddress.TryParse(forwarded, out var client)
            ? $"{client} via {remote}"
            : remote.ToString();
        return text.Length <= 64 ? text : text[..64];
    }

    /// <summary>Loopback or a private network (RFC 1918 / IPv6 unique-local): where our own proxies run.</summary>
    private static bool IsLocal(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip)) return true;
        if (ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6) return (ip.GetAddressBytes()[0] & 0xFE) == 0xFC;
        var b = ip.GetAddressBytes();
        return b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168);
    }
}
