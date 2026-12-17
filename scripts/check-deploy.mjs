#!/usr/bin/env node
// Pre-flight check against the deployment portal's quality gate. Run: node scripts/check-deploy.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const errors = [];
const ok = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { errors.push(msg); console.log(`  ✗ ${msg}`); };
const read = (p) => readFileSync(join(root, p), 'utf8');

console.log('1. Repo layout');
for (const p of ['docker-compose.prod.yml', 'backend', 'frontend', 'database', '.env.prod']) {
  existsSync(join(root, p)) ? ok(p) : fail(`missing ${p}`);
}

console.log('2. Port contract and profiles');
const compose = read('docker-compose.prod.yml');
const portLines = compose.split('\n').filter((l) => /^\s*-\s*["']?[^#]*:\d+/.test(l) && /ports:/.test(compose));
const published = compose.match(/\$\{PORT\}:\d+/g) ?? [];
published.length === 1 ? ok('exactly one service publishes ${PORT}') : fail(`\${PORT} published ${published.length} times (need 1)`);
const hardPorts = compose.split('\n').filter((l) => /^\s*-\s*["']?\d+:\d+/.test(l));
hardPorts.length === 0 ? ok('no hard-coded host ports') : fail(`hard-coded host ports: ${hardPorts.map((l) => l.trim()).join(', ')}`);
const profiles = [...compose.matchAll(/profiles:\s*\[([^\]]*)\]/g)].map((m) => m[1].trim());
profiles.every((p) => p.replace(/["']/g, '') === 'prod') ? ok('profiles: none or [prod] only') : fail(`non-prod profiles: ${profiles.join(' | ')}`);
void portLines;

console.log('3. Dockerfiles: non-root USER + HEALTHCHECK');
const builds = [...compose.matchAll(/build:\s*(\S+)/g)].map((m) => m[1]);
for (const ctx of builds) {
  const df = join(ctx, 'Dockerfile');
  if (!existsSync(join(root, df))) { fail(`${df} missing`); continue; }
  const text = read(df);
  const users = [...text.matchAll(/^USER\s+(\S+)/gm)].map((m) => m[1]);
  const lastUser = users.at(-1);
  lastUser && !['root', '0', '0:0'].includes(lastUser) ? ok(`${df}: USER ${lastUser}`) : fail(`${df}: no non-root USER`);
  /^HEALTHCHECK\s/m.test(text) ? ok(`${df}: HEALTHCHECK`) : fail(`${df}: no HEALTHCHECK`);
}

console.log('4. App binds to 0.0.0.0');
const bindChecks = [
  ['backend/workflow-service/Dockerfile', /ASPNETCORE_URLS=http:\/\/0\.0\.0\.0:/],
  ['backend/ai-service/Dockerfile', /--host",\s*"0\.0\.0\.0"/],
  ['frontend/nginx.conf', /listen\s+8080;/],
];
for (const [f, re] of bindChecks) re.test(read(f)) ? ok(f) : fail(`${f}: not bound to all interfaces`);

console.log('5. Secrets and eval()');
const skipDirs = new Set(['node_modules', 'dist', 'target', '.git', '__pycache__', '.pytest_cache', 'Documentation', '.venv']);
const exts = /\.(java|cs|csproj|ts|tsx|js|mjs|py|yml|yaml|json|sh|conf|properties|sql|env|prod)$|Dockerfile$/;
const secretRe = [
  /(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["'][^"'${}\s]{6,}["']/i,
  /^(?!#)\s*(export\s+)?[A-Z0-9_]*(PASSWORD|SECRET|API_KEY|TOKEN)[A-Z0-9_]*\s*=\s*(?!["']?\$)[^\s]+/m,
  /-----BEGIN (RSA |EC )?PRIVATE KEY-----/,
  /AKIA[0-9A-Z]{16}/,
];
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const p = join(dir, name);
    statSync(p).isDirectory() ? walk(p) : exts.test(name) && files.push(p);
  }
};
walk(root);
let findings = 0;
for (const f of files) {
  const rel = relative(root, f).replaceAll('\\', '/');
  if (rel === 'scripts/check-deploy.mjs') continue;
  const text = readFileSync(f, 'utf8');
  if (/\beval\s*\(/.test(text)) { fail(`${rel}: eval() call`); findings++; }
  for (const re of secretRe) if (re.test(text)) { fail(`${rel}: possible hard-coded secret (${re.source.slice(0, 30)}…)`); findings++; }
}
findings === 0 && ok(`${files.length} files scanned, no eval() or hard-coded secrets`);

console.log(errors.length ? `\nFAILED: ${errors.length} problem(s)` : '\nPASSED: ready for the deployment portal');
process.exit(errors.length ? 1 : 0);
