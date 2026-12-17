// DEV-ONLY: swapped in for src/dev-stub.ts by the "preview" configuration (angular.json fileReplacements), which
// only `npm run preview` uses. It answers the API from fixture data, with no sign-in, so screens can be checked on a
// machine without Keycloak/PostgreSQL. Pick a role with ?as=owner|approver|admin|auditor|clerk|applicant before the #.
import type { TaskItem } from '../src/app/core/api';
import { keycloak } from '../src/app/core/auth';
import fixture from '../preview/fixture-trade-licence.json';

type Json = Record<string, unknown>;

const PEOPLE: Record<string, Json> = {
  owner: { username: 'rakesh', name: 'Rakesh Patel', roles: ['PROCESS_OWNER', 'ADMIN'], groups: [] },
  approver: { username: 'meena', name: 'Meena Shah', roles: ['APPROVER'], groups: ['DEPUTY_COMMISSIONER'] },
  clerk: { username: 'amit', name: 'Amit Desai', roles: ['PARTICIPANT'], groups: ['CLERK'] },
  applicant: { username: 'priya', name: 'Priya Joshi', roles: ['PARTICIPANT'], groups: ['APPLICANT'] },
  admin: { username: 'nisha', name: 'Nisha Rao', roles: ['ADMIN'], groups: [] },
  auditor: { username: 'kavita', name: 'Kavita Rao', roles: ['AUDITOR'], groups: [] },
};

export async function installStub(): Promise<boolean> {
  const who = new URLSearchParams(location.search).get('as') ?? 'owner';
  const me = PEOPLE[who] ?? PEOPLE['owner'];
  Object.assign(keycloak, { updateToken: async () => true, logout: async () => undefined });

  // Mutable copy, so test → submit → approve → live can be walked through in one session.
  const v: Json = structuredClone(fixture) as Json;
  const steps = (v['model'] as { steps: Json[] }).steps;
  const now = () => new Date().toISOString();
  const names = new Map(steps.map((x) => [x['id'] as string, x['name_en'] as string]));
  const p = (ids: string[]) => ids.filter((i) => !['docsOk', 'areaCheck'].includes(i)).map((i) => ({ stepId: i, name: names.get(i) ?? i, role: null }));
  const run = {
    status: 'PASSED', stepsTotal: steps.length, stepsCovered: steps.length, notReached: [], ranAt: now(), ranBy: 'rakesh',
    cases: [
      { name: 'Main path', variables: { docsComplete: true, shopArea: 501 }, endedAt: 'Licence issued', passed: true, message: 'Finished',
        path: p(['apply', 'scrutiny', 'docsOk', 'inspect', 'areaCheck', 'fireNoc', 'approve']) },
      { name: 'Docs complete = false', variables: { docsComplete: false, shopArea: 501 }, endedAt: 'Licence issued', passed: true, message: 'Finished',
        path: p(['apply', 'scrutiny', 'docsOk', 'apply', 'scrutiny', 'docsOk', 'inspect', 'areaCheck', 'fireNoc', 'approve']) },
      { name: 'Shop area = 500', variables: { docsComplete: true, shopArea: 500 }, endedAt: 'Licence issued', passed: true, message: 'Finished',
        path: p(['apply', 'scrutiny', 'docsOk', 'inspect', 'areaCheck', 'approve']) },
    ],
  };
  const approval = (status: string, checkerComment: string | null = null) => ({
    id: 7, status, maker: 'rakesh', checker: status === 'PENDING' ? null : 'meena', makerComment: 'Added fire NOC for big shops.',
    checkerComment, submittedAt: now(), decidedAt: null,
  });
  if (who === 'approver') { v['status'] = 'PENDING_APPROVAL'; v['approval'] = approval('PENDING'); v['testRun'] = run; }

  const task: TaskItem = {
    id: 't-1', stepId: 'scrutiny', name: 'Document scrutiny', role: 'CLERK', processKey: 'trade_licence', processName: 'Trade Licence',
    reference: 'TL-2026-00001', createdAt: now(), dueAt: '2026-12-16T10:00:00Z', overdue: true, assignee: null,
  };
  const applyTask: TaskItem = { ...task, id: 't-2', stepId: 'apply', name: 'Submit application', role: 'APPLICANT', reference: 'TL-2026-00002',
    dueAt: null, overdue: false, assignee: 'priya' };
  const users = [
    { id: 'u1', name: 'Meena Shah', email: 'meena.s@gov.example', roles: ['APPROVER'], department: 'Urban Development', lastActive: now(), active: true },
    { id: 'u2', name: 'Rakesh Patel', email: 'rakesh.p@gov.example', roles: ['PROCESS_OWNER', 'ADMIN'], department: 'Urban Development', lastActive: now(), active: true },
    { id: 'u3', name: 'Amit Desai', email: 'amit.d@gov.example', roles: ['PARTICIPANT'], department: 'Licensing', lastActive: '2026-12-17T09:05:00+05:30', active: true },
    { id: 'u4', name: 'Arjun Mehta', email: 'arjun.m@gov.example', roles: ['PARTICIPANT'], department: 'Fire & Emergency', lastActive: '2026-12-16T15:40:00+05:30', active: true },
    { id: 'u5', name: 'Nisha Rao', email: 'nisha.r@gov.example', roles: ['ADMIN'], department: 'IT Cell', lastActive: now(), active: true },
    { id: 'u6', name: 'Vikram Joshi', email: 'vikram.j@gov.example', roles: ['PARTICIPANT'], department: 'Health', lastActive: '2026-12-14T12:00:00+05:30', active: false },
    { id: 'u7', name: 'Kavita Rao', email: 'kavita.r@gov.example', roles: ['AUDITOR'], department: 'Revenue', lastActive: '2026-12-15T10:30:00+05:30', active: true },
  ];
  const policies = [
    { key: 'maxSlaDays', label: 'Longest time limit for one step', description: 'Steps with a longer limit fail the checks.', value: 30, unit: 'days', min: 1, max: 90 },
    { key: 'maxTotalDays', label: 'Longest total time for a service', description: 'Shown to citizens as the promised time.', value: 45, unit: 'days', min: 5, max: 180 },
    { key: 'makerChecker', label: 'Maker and checker must be different people', description: 'Required by the brief. Turning it off is logged.', value: true },
    { key: 'testBeforeApproval', label: 'Test must pass before approval', description: 'A version can be sent only after a passing test run.', value: true },
    { key: 'gujaratiNames', label: 'Gujarati name required for every step', description: 'Citizen-facing steps must have a Gujarati name.', value: false },
  ];
  const ai = { provider: 'OpenAI', model: 'gpt-4.1', keyConfigured: true, gujarati: true, autoFix: true, maxSteps: 30 };
  const audit = () => [
      { at: now(), actor: 'Meena Shah', action: 'approved', target: 'Birth Certificate v4', detail: 'Looks right.' },
      { at: now(), actor: 'Rakesh Patel', action: 'sent for approval', target: 'Trade Licence v2', detail: 'Added fire NOC for big shops.' },
      { at: '2026-12-17T08:30:00+05:30', actor: 'Nisha Rao', action: 'changed policy', target: 'Longest time limit', detail: '45 → 30 days' },
      { at: '2026-12-16T18:10:00+05:30', actor: 'Rakesh Patel', action: 'made live', target: 'New Water Connection v6', detail: null },
      { at: '2026-12-16T16:00:00+05:30', actor: 'Nisha Rao', action: 'turned off access for', target: 'Vikram Joshi', detail: 'On leave' },
      { at: '2026-12-16T11:20:00+05:30', actor: 'Forge AI', action: 'drafted', target: 'Building Permission v1', detail: 'gpt-4.1, 7.2 s' },
      { at: '2026-12-15T10:05:00+05:30', actor: 'Meena Shah', action: 'returned', target: 'Property Name Transfer v2', detail: 'Add a 30-day objection period.' },
  ];
  let tasks: TaskItem[] = who === 'applicant' ? [applyTask] : [task];

  const routes: Record<string, () => unknown> = {
    'GET /api/me': () => me,
    'GET /api/public/status': () => ({ database: 'UP', workflowEngine: 'UP', aiService: 'UP' }),
    'GET /api/v1/processes': () => [
      { key: 'trade_licence', name: 'Trade Licence', status: v['status'], updated_at: now(), latest_version: v['version'], live_version: v['liveVersion'] ?? null,
        owner: 'Rakesh Patel', last_deployed_at: v['status'] === 'LIVE' ? now() : null },
      { key: 'birth_certificate', name: 'Birth Certificate', status: 'LIVE', updated_at: '2026-12-15T16:05:00+05:30', latest_version: 4, live_version: 4,
        owner: 'Rakesh Patel', last_deployed_at: '2026-12-15T16:05:00+05:30' },
      { key: 'building_permission', name: 'Building Permission', status: 'PENDING_APPROVAL', updated_at: '2026-12-16T11:20:00+05:30', latest_version: 3, live_version: null,
        owner: 'Kiran Shah', last_deployed_at: null },
      { key: 'water_connection', name: 'New Water Connection', status: 'LIVE', updated_at: '2026-12-12T09:40:00+05:30', latest_version: 6, live_version: 6,
        owner: 'Kiran Shah', last_deployed_at: '2026-12-12T09:40:00+05:30' },
      { key: 'property_mutation', name: 'Property Name Transfer', status: 'RETURNED', updated_at: '2026-12-16T17:02:00+05:30', latest_version: 2, live_version: null,
        owner: 'Rakesh Patel', last_deployed_at: null },
      { key: 'property_tax', name: 'Property Tax Assessment', status: 'RETIRED', updated_at: '2026-11-28T12:00:00+05:30', latest_version: 3, live_version: null,
        owner: 'Kiran Shah', last_deployed_at: '2026-10-02T10:00:00+05:30' },
    ],
    'GET /api/v1/processes/trade_licence/latest': () => v,
    'POST /api/v1/processes/generate': () => v,
    'GET /api/v1/processes/trade_licence/conversation': () => [
      { role: 'USER', text: 'Trade licence: the applicant applies online…', version: 1, at: now() },
      { role: 'USER', text: 'Add a fire NOC step for shops over 500 sq ft', version: 2, at: now() },
      { role: 'ASSISTANT', text: 'Done. Added "Fire NOC" (Fire officer).', version: 2, at: now() },
    ],
    'GET /api/v1/processes/trade_licence/versions': () => [
      { number: 2, cause: 'CHAT', status: v['status'], author: 'rakesh', createdAt: now() },
      { number: 1, cause: 'GENERATE', status: 'CHECKED', author: 'rakesh', createdAt: '2026-12-17T09:10:00+05:30' },
    ],
    'POST /api/v1/processes/trade_licence/refine': () => ({
      ...v, changes: [{ kind: 'CHANGED', stepId: 'scrutiny', text: '"Document scrutiny" time limit: 2 days → 1 day' }],
    }),
    'POST /api/v1/processes/trade_licence/test': () => { v['status'] = 'TESTED'; v['testRun'] = run; return run; },
    'POST /api/v1/processes/trade_licence/submit': () => { v['status'] = 'PENDING_APPROVAL'; v['approval'] = approval('PENDING'); return { status: 'PENDING_APPROVAL' }; },
    'POST /api/v1/approvals/7/decision': () => { v['status'] = 'APPROVED'; v['approval'] = approval('APPROVED', 'Looks right.'); return { status: 'APPROVED' }; },
    'POST /api/v1/processes/trade_licence/go-live': () => { v['status'] = 'LIVE'; v['liveVersion'] = v['version']; return { processKey: 'trade_licence', version: v['version'] }; },
    'GET /api/v1/approvals': () => [
      ...(v['status'] === 'PENDING_APPROVAL'
        ? [{ id: 7, processKey: 'trade_licence', processName: 'Trade Licence', version: v['version'], maker: 'rakesh', makerComment: 'Added fire NOC for big shops.', submittedAt: now(), testStatus: 'PASSED' }]
        : []),
      { id: 6, processKey: 'building_permission', processName: 'Building Permission', version: 3, maker: 'rakesh', makerComment: 'Split site visit by zone.', submittedAt: '2026-12-14T11:20:00+05:30', testStatus: 'PASSED' },
    ],
    'GET /api/v1/insights': () => ({
      scope: who === 'owner' && !(me['roles'] as string[]).includes('ADMIN') ? 'OWN' : 'ALL',
      configTime: { medianHours: v['status'] === 'LIVE' ? 1.4 : 1.6, targetHours: 2 },
      firstPass: { passed: 6, total: 7 },
      deployments30d: v['status'] === 'LIVE' ? 5 : 4,
      rejections30d: 1,
      processes: [
        { key: 'trade_licence', name: 'Trade Licence', configHours: v['status'] === 'LIVE' ? 1.2 : null, lastDeployedAt: v['status'] === 'LIVE' ? now() : null },
        { key: 'birth_certificate', name: 'Birth Certificate', configHours: 1.4, lastDeployedAt: '2026-12-15T16:05:00+05:30' },
        { key: 'building_permission', name: 'Building Permission', configHours: null, lastDeployedAt: null },
        { key: 'water_connection', name: 'New Water Connection', configHours: 1.8, lastDeployedAt: '2026-12-12T09:40:00+05:30' },
        { key: 'property_mutation', name: 'Property Name Transfer', configHours: null, lastDeployedAt: null },
      ],
      activity: audit().slice(0, 8),
    }),
    'GET /api/v1/services': () => [{ key: 'trade_licence', name: 'Trade Licence', nameGu: 'વેપાર લાઇસન્સ', version: 2 }],
    'POST /api/v1/services/trade_licence/start': () => ({ applicationId: 'a-3', reference: 'TL-2026-00003' }),
    'GET /api/v1/applications/mine': () => [
      { id: 'a-2', reference: 'TL-2026-00002', processName: 'Trade Licence', startedAt: now(), finished: false, where: 'Submit application (waiting for you)', endedAt: null },
      { id: 'a-0', reference: 'TL-2026-00000', processName: 'Trade Licence', startedAt: '2026-12-10T10:00:00Z', finished: true, where: 'Licence issued', endedAt: now() },
    ],

    // Master admin (sample data; the real endpoints are still to be built).
    'GET /api/v1/admin/stats': () => ({ activeUsers: 128, departments: 6, liveWorkflows: 14, withinSla: 94 }),
    'GET /api/v1/admin/users': () => users,
    'POST /api/v1/admin/users': () => ({ id: 'u-' + Date.now(), name: 'New user', email: 'new.user@gov.example', roles: ['PARTICIPANT'], department: 'Licensing', lastActive: null, active: true }),
    'GET /api/v1/admin/roles': () => [
      { code: 'ADMIN', name: 'Master admin', users: 3, permissions: ['Manage users', 'Set policies', 'AI settings', 'Read audit log'] },
      { code: 'PROCESS_OWNER', name: 'Process owner', users: 20, permissions: ['Forge workflows', 'Change by chat', 'Run tests', 'Send for approval', 'Make live'] },
      { code: 'APPROVER', name: 'Approver', users: 13, permissions: ['Approve or return', 'Read workflows'] },
      { code: 'PARTICIPANT', name: 'Officer', users: 84, permissions: ['Work tasks', 'Read applications'] },
      { code: 'AUDITOR', name: 'Auditor', users: 8, permissions: ['Read everything', 'Read audit log'] },
    ],
    'GET /api/v1/admin/departments': () => [
      { id: 'd1', name: 'Urban Development', nameGu: 'શહેરી વિકાસ', head: 'Meena Shah', officers: 34, liveServices: 5, slaMet: 96 },
      { id: 'd2', name: 'Licensing', nameGu: 'પરવાના', head: 'Amit Desai', officers: 21, liveServices: 3, slaMet: 91 },
      { id: 'd3', name: 'Fire & Emergency', nameGu: 'અગ્નિશમન', head: 'Arjun Mehta', officers: 18, liveServices: 2, slaMet: 88 },
      { id: 'd4', name: 'Health', nameGu: 'આરોગ્ય', head: 'Vikram Joshi', officers: 26, liveServices: 2, slaMet: 97 },
      { id: 'd5', name: 'Revenue', nameGu: 'મહેસૂલ', head: 'Kavita Rao', officers: 19, liveServices: 1, slaMet: 93 },
      { id: 'd6', name: 'IT Cell', nameGu: 'આઈટી સેલ', head: 'Nisha Rao', officers: 10, liveServices: 1, slaMet: 99 },
    ],
    'GET /api/v1/admin/policies': () => policies,
    'PUT /api/v1/admin/policies': () => policies,
    'GET /api/v1/admin/ai-settings': () => ai,
    'PUT /api/v1/admin/ai-settings': () => ai,
    'GET /api/v1/admin/audit': () => audit(),
    'GET /api/v1/tasks': () => tasks,
    'GET /api/v1/tasks/t-1': () => ({
      task, application: [{ key: 'applicantName', label: 'Applicant name', value: 'Priya Joshi' }, { key: 'shopArea', label: 'Shop area (sq ft)', value: 650 }],
      fields: [{ key: 'docsComplete', label_en: 'Documents complete?', label_gu: null, type: 'boolean', required: true }],
    }),
    'GET /api/v1/tasks/t-2': () => ({
      task: applyTask, application: [],
      fields: [
        { key: 'applicantName', label_en: 'Applicant name', label_gu: 'અરજદારનું નામ', type: 'text', required: true },
        { key: 'shopArea', label_en: 'Shop area (sq ft)', label_gu: null, type: 'number', required: true },
        { key: 'documents', label_en: 'Documents', label_gu: null, type: 'file', required: false },
      ],
    }),
    'POST /api/v1/tasks/t-1/complete': () => { tasks = tasks.filter((t) => t.id !== 't-1'); return { status: 'DONE' }; },
    'POST /api/v1/tasks/t-2/complete': () => { tasks = tasks.filter((t) => t.id !== 't-2'); return { status: 'DONE' }; },
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
    const route = routes[`${(init?.method ?? 'GET').toUpperCase()} ${url}`];
    if (!route) return realFetch(input, init);
    if (url.endsWith('/generate')) await new Promise((r) => setTimeout(r, 4200));
    if (url.endsWith('/refine')) await new Promise((r) => setTimeout(r, 1800));
    return new Response(JSON.stringify(route()), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  return true;
}
