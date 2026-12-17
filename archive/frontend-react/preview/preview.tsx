// DEV-ONLY: renders the real app with fixture data and no sign-in, for visual checks on a machine
// without Keycloak/Postgres. Loaded only by preview.html, which the production build never includes.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'ux4g-web-components/styles.css';
import 'ux4g-web-components/design-system';
import '../src/theme.css';
import '../src/app.css';
import { restoreMode } from '../src/theme-mode';
import App from '../src/App';
import { keycloak } from '../src/auth';
import fixture from './fixture-trade-licence.json';

if (!import.meta.env.DEV) throw new Error('preview is dev-only');

Object.assign(keycloak, { updateToken: async () => true, logout: async () => undefined });

const routes: Record<string, unknown> = {
  '/api/me': { username: 'rakesh', name: 'Rakesh Patel', roles: ['PROCESS_OWNER'], groups: ['SECTION_OFFICER'] },
  '/api/v1/processes': [
    { key: 'trade_licence', name: 'Trade Licence', status: 'CHECKED', updated_at: '2026-12-17T11:20:00+05:30', latest_version: 2 },
    { key: 'birth_certificate', name: 'Birth Certificate', status: 'LIVE', updated_at: '2026-12-15T16:05:00+05:30', latest_version: 4 },
    { key: 'water_connection', name: 'New Water Connection', status: 'PENDING_APPROVAL', updated_at: '2026-12-16T10:42:00+05:30', latest_version: 1 },
  ],
  '/api/v1/processes/trade_licence/latest': fixture,
  '/api/public/status': { database: 'UP', workflowEngine: 'UP', aiService: 'UP' },
};
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
  if (url === '/api/v1/processes/generate') {
    await new Promise((r) => setTimeout(r, 1500));
    return new Response(JSON.stringify(fixture), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  if (url in routes) return new Response(JSON.stringify(routes[url]), { status: 200, headers: { 'Content-Type': 'application/json' } });
  return realFetch(input, init);
};

restoreMode();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
