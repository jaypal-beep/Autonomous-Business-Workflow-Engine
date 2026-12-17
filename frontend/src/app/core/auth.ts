import { isDevMode } from '@angular/core';
import Keycloak from 'keycloak-js';

// Keycloak is served on the same origin under /auth (see nginx.conf), so no CORS or absolute URLs.
export const keycloak = new Keycloak({
  url: `${window.location.origin}/auth`,
  realm: 'flowforge',
  clientId: 'flowforge-web',
});

/**
 * keycloak: the normal sign-in. local: the API runs with AUTH_MODE=Local (Development only) and signs people in itself,
 * so the app works without Keycloak. The API decides; the web app only asks.
 */
export type AuthMode = 'keycloak' | 'local';
let mode: AuthMode = 'keycloak';
export const authMode = () => mode;

const LOCAL_KEY = 'ff-local-session';
type LocalSession = { token: string; expiresAt: string };

function localToken(): string | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(LOCAL_KEY) ?? 'null') as LocalSession | null;
    return s && new Date(s.expiresAt).getTime() > Date.now() + 30_000 ? s.token : null;
  } catch {
    return null;
  }
}

/** Shown on the start screen when the app can't start; the text is for the person at the browser. */
export class StartError extends Error {}

/** The API's answer to "how do people sign in?". Anything else (no API, no proxy, an HTML page) is an error, never a guess. */
async function fetchMode(): Promise<AuthMode> {
  let cfg: { mode?: unknown } | null = null;
  try {
    const res = await fetch('/api/public/auth-config', { headers: { Accept: 'application/json' } });
    if (res.ok && (res.headers.get('content-type') ?? '').includes('application/json')) cfg = await res.json();
  } catch {
    // handled below
  }
  if (cfg?.mode === 'local' || cfg?.mode === 'keycloak') return cfg.mode;
  throw new StartError(
    'The FlowForge API is not reachable. Start the .NET service on port 8081, and start this app with "npm start" so /api is proxied to it.',
  );
}

/** True when signed in. With local sign-in and nobody signed in yet it returns false, and main.ts shows the sign-in screen. */
export async function initAuth(): Promise<boolean> {
  // We only get here on /auth/... if the sign-in page itself was answered by this app: redirecting again would loop.
  if (window.location.pathname.startsWith('/auth/')) {
    throw new StartError('The sign-in service (Keycloak) is not reachable at /auth. Open the app at its start page once it is running.');
  }
  mode = await fetchMode();
  if (mode === 'local') return localToken() !== null;
  // Local development never uses Keycloak (no Docker here): say what to change instead of redirecting to it.
  if (isDevMode()) {
    throw new StartError('The API is set to sign in with Keycloak. For local development set AUTH_MODE=Local and run the API in Development.');
  }
  return keycloak.init({ onLoad: 'login-required', pkceMethod: 'S256', checkLoginIframe: false });
}

export type LocalPerson = { username: string; name: string; department: string | null; roles: string[]; groups: string[] };

/** Local sign-in only: the people who may sign in. */
export async function localPeople(): Promise<LocalPerson[]> {
  const res = await fetch('/api/local-auth/users');
  if (!res.ok) throw new Error('The workflow service is not reachable. Is the API running on port 8081?');
  return res.json() as Promise<LocalPerson[]>;
}

/** Local sign-in only: signs in as this person and keeps the token for this browser tab. */
export async function localSignIn(username: string): Promise<void> {
  const res = await fetch('/api/local-auth/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message ?? `${res.status} ${res.statusText}`);
  sessionStorage.setItem(LOCAL_KEY, JSON.stringify(body as LocalSession));
}

export function signOut() {
  if (mode === 'local') {
    sessionStorage.removeItem(LOCAL_KEY);
    window.location.replace(window.location.pathname);
  } else {
    keycloak.logout({ redirectUri: window.location.origin });
  }
}

async function bearer(): Promise<string | undefined> {
  if (mode === 'local') {
    const t = localToken();
    if (!t) signOut();
    return t ?? undefined;
  }
  await keycloak.updateToken(30);
  return keycloak.token;
}

/** fetch wrapper that refreshes and attaches the access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await bearer();
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  // Local tokens stop working when the API restarts (it makes a new signing key) or access is turned off.
  if (res.status === 401 && mode === 'local') signOut();
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? `${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}
