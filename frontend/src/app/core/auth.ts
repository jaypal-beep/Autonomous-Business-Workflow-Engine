import Keycloak from 'keycloak-js';

// Keycloak is served on the same origin under /auth (see nginx.conf), so no CORS or absolute URLs.
export const keycloak = new Keycloak({
  url: `${window.location.origin}/auth`,
  realm: 'flowforge',
  clientId: 'flowforge-web',
});

export async function initAuth(): Promise<boolean> {
  return keycloak.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false });
}

/** fetch wrapper that refreshes and attaches the access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  await keycloak.updateToken(30);
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${keycloak.token}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? `${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}
