import { api } from './auth';

export type Issue = { code: string; severity: 'ERROR' | 'WARNING'; elementId: string | null; message: string };
// The Process Model keeps the AI contract's snake_case field names on the wire (backend @JsonProperty).
export type Step = {
  id: string; type: 'start' | 'userTask' | 'serviceTask' | 'decision' | 'end';
  name_en: string; name_gu: string | null; role: string | null; sla_days: number | null; form?: FormField[] | null;
};
export type Flow = { source: string; target: string; condition: string | null; label: string | null };
export type FormField = { key: string; label_en: string; label_gu: string | null; type: string | null; required: boolean };
export type Change = { kind: 'ADDED' | 'REMOVED' | 'CHANGED'; stepId: string | null; text: string };
export type Approval = {
  id: number; status: string; maker: string; checker: string | null;
  makerComment: string | null; checkerComment: string | null; submittedAt: string; decidedAt: string | null;
};
export type TestCase = {
  name: string; variables: Record<string, unknown>; path: { stepId: string; name: string; role: string | null }[];
  endedAt: string | null; passed: boolean; message: string;
};
export type TestRun = {
  status: 'PASSED' | 'FAILED'; stepsTotal: number; stepsCovered: number; notReached: string[];
  cases: TestCase[]; ranAt: string; ranBy: string;
};
export type VersionView = {
  processKey: string; processName: string; version: number; status: string; source: string;
  notes: string[]; issues: Issue[]; bpmnXml: string | null;
  model: { key: string; name_en: string; name_gu: string | null; steps: Step[]; flows: Flow[] };
  changes?: Change[]; liveVersion?: number | null; approval?: Approval | null; testRun?: TestRun | null;
  author?: string | null; createdAt?: string | null;
};
export type VersionRow = { number: number; cause: string; status: string; author: string; createdAt: string };
export type Turn = { role: 'USER' | 'ASSISTANT'; text: string; version: number | null; at: string };
export type ProcessRow = {
  key: string; name: string; status: string; updated_at: string; latest_version: number | null; live_version?: number | null;
  /** Display name of the process owner (SRS S-02). */
  owner?: string | null;
  /** When any version was last made live (SRS FR-016). */
  last_deployed_at?: string | null;
};
export type ApprovalItem = {
  id: number; processKey: string; processName: string; version: number; maker: string;
  makerComment: string | null; submittedAt: string; testStatus: string | null;
};
export type LiveService = { key: string; name: string; nameGu: string | null; version: number };
export type TaskItem = {
  id: string; stepId: string; name: string; role: string | null; processKey: string; processName: string;
  reference: string; createdAt: string; dueAt: string | null; overdue: boolean; assignee: string | null;
  /** Optional until the API sends it; lets the task page load the tracker (S-07). */
  applicationId?: string;
};
export type TaskDetail = { task: TaskItem; fields: FormField[]; application: { key: string; label: string; value: unknown }[] };
/** One application with its route so far (SRS FR-010.4 tracker). */
export type ApplicationDetail = {
  id: string; reference: string; processName: string; startedAt: string; finished: boolean; endedAt: string | null;
  steps: { id: string; name: string; nameGu: string | null; role: string | null; status: 'done' | 'now' | 'next'; at: string | null; by: string | null }[];
  history: { at: string; who: string; text: string }[];
};
export type ApplicationItem = {
  id: string; reference: string; processName: string; startedAt: string; finished: boolean; where: string; endedAt: string | null;
};
export type Me = { username: string; name: string; roles: string[]; groups: string[] };
export type Status = Record<string, string>;

/**
 * KPIs for the Overview (SRS FR-016 / S-10). Owners get their own workflows (scope OWN); admins, auditors and
 * approvers get every workflow (scope ALL). Counts cover the last 30 days. Contract: docs/handoff/insights-api.md.
 */
export type ProcessInsight = { key: string; name: string; configHours: number | null; lastDeployedAt: string | null };
export type Insights = {
  scope: 'OWN' | 'ALL';
  /** Median hours from first description to live, over workflows that went live. Target from the SRS: 2 h. */
  configTime: { medianHours: number | null; targetHours: number };
  /** Drafts that passed the checks on the first try / drafts checked. */
  firstPass: { passed: number; total: number };
  deployments30d: number;
  rejections30d: number;
  processes: ProcessInsight[];
  /** Latest audit events the user may see, newest first (max 8). */
  activity: AuditEvent[];
};

export const getMe = () => api<Me>('/api/me');
export const listProcesses = () => api<ProcessRow[]>('/api/v1/processes');
export const getLatest = (key: string) => api<VersionView>(`/api/v1/processes/${encodeURIComponent(key)}/latest`);
export const generate = (description: string, language: 'en' | 'gu') =>
  api<VersionView>('/api/v1/processes/generate', { method: 'POST', body: JSON.stringify({ description, language }) });
export const getInsights = () => api<Insights>('/api/v1/insights');
export const getStatus = () => fetch('/api/public/status').then((r) => r.json() as Promise<Status>);

const p = (key: string) => `/api/v1/processes/${encodeURIComponent(key)}`;
const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const refine = (key: string, message: string, language: 'en' | 'gu') => post<VersionView>(`${p(key)}/refine`, { message, language });
export const getVersions = (key: string) => api<VersionRow[]>(`${p(key)}/versions`);
export const getVersion = (key: string, n: number) => api<VersionView>(`${p(key)}/versions/${n}`);
/** Manual edit on the map: saves the whole model as a new version (cause MANUAL), checked again like any change. */
export const saveModel = (key: string, model: VersionView['model']) =>
  api<VersionView>(`${p(key)}/model`, { method: 'PUT', body: JSON.stringify({ model }) });
export const restoreVersion = (key: string, n: number) => post<VersionView>(`${p(key)}/versions/${n}/restore`);
export const getConversation = (key: string) => api<Turn[]>(`${p(key)}/conversation`);
export const runTest = (key: string) => post<TestRun>(`${p(key)}/test`);
export const submitForApproval = (key: string, comment: string) => post<{ status: string }>(`${p(key)}/submit`, { comment });
export const goLive = (key: string) => post<{ processKey: string; version: number }>(`${p(key)}/go-live`);

export const listApprovals = () => api<ApprovalItem[]>('/api/v1/approvals');
export const decide = (id: number, decision: 'APPROVE' | 'RETURN', comment: string) =>
  post<{ status: string }>(`/api/v1/approvals/${id}/decision`, { decision, comment });

export const listServices = () => api<LiveService[]>('/api/v1/services');
export const startService = (key: string) =>
  post<{ applicationId: string; reference: string }>(`/api/v1/services/${encodeURIComponent(key)}/start`);
export const myApplications = () => api<ApplicationItem[]>('/api/v1/applications/mine');
export const listTasks = () => api<TaskItem[]>('/api/v1/tasks');
export const getTask = (id: string) => api<TaskDetail>(`/api/v1/tasks/${encodeURIComponent(id)}`);
/** Take a team task so it is assigned to you (SRS FR-010.2). */
export const claimTask = (id: string) => post<TaskItem>(`/api/v1/tasks/${encodeURIComponent(id)}/claim`);
export const getApplication = (id: string) => api<ApplicationDetail>(`/api/v1/applications/${encodeURIComponent(id)}`);
export const completeTask = (id: string, values: Record<string, unknown>) =>
  post<{ status: string }>(`/api/v1/tasks/${encodeURIComponent(id)}/complete`, { values });

/** Role code → readable name ("HEALTH_INSPECTOR" → "Health inspector"). */
export const roleLabel = (role: string | null | undefined) =>
  role ? role.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : '-';

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const fmtDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '-');
/** "just now", "25 min ago", "3 h ago", "2 days ago". */
export const fmtAgo = (iso: string | null | undefined, now = Date.now()) => {
  if (!iso) return '-';
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};
/** 0.75 → "45 min", 1.8 → "1.8 h", 30 → "1.3 days". */
export const fmtHours = (h: number | null | undefined) =>
  h == null ? '-' : h < 1 ? `${Math.round(h * 60)} min` : h < 24 ? `${+h.toFixed(1)} h` : `${+(h / 24).toFixed(1)} days`;
export const fmtDateTime = (iso: string | null | undefined) => (iso ? dateTimeFmt.format(new Date(iso)) : '-');

// ───────── Master admin (/api/v1/admin, ADMIN only) ─────────
export type AdminUser = {
  id: string; name: string; email: string | null; roles: string[]; department: string | null; lastActive: string | null; active: boolean;
  /** Business roles (role catalogue codes, Keycloak groups), e.g. CLERK. */
  groups?: string[];
};
/** Role catalogue entry (SRS UC-08, data model role_catalogue). */
export type BusinessRole = { code: string; nameEn: string; nameGu: string | null; active: boolean; users: number };
/** slaMet: % of tasks with a time limit done on time; null until there are any. */
export type Department = { id: string; name: string; nameGu: string | null; head: string | null; officers: number; liveServices: number; slaMet: number | null };
export type RoleRow = { code: string; name: string; users: number; permissions: string[] };
export type Policy = { key: string; label: string; description: string; value: number | boolean; unit?: string; min?: number; max?: number };
export type AiSettings = {
  provider: string; model: string; keyConfigured: boolean; gujarati: boolean; autoFix: boolean; maxSteps: number;
  /** SRS FR-015: shown only when the server sends them. */
  temperature?: number; timeoutSec?: number;
  /** Last 30 days (persona P4: monitor AI usage). Optional. */
  usage?: { calls: number; tokens: number; avgSeconds: number; failed: number } | null;
};
/** SRS §8.2 policy pack, data model policy_rule. */
export type PolicyRule = { code: string; description: string; severity: 'ERROR' | 'WARNING'; active: boolean };
export type PolicyPack = { name: string; rules: PolicyRule[] };
/** SRS FR-015 SLA calendar. workingDays: 0 = Sunday … 6 = Saturday; holidays: ISO dates. */
export type SlaCalendar = { workingDays: number[]; holidays: { date: string; name: string }[] };
export type AuditEvent = { at: string; actor: string; action: string; target: string; detail: string | null; version?: number | null; ip?: string | null };
export type AdminStats = { activeUsers: number; departments: number; liveWorkflows: number; withinSla: number | null };

const A = '/api/v1/admin';
export const adminStats = () => api<AdminStats>(`${A}/stats`);
export const adminUsers = () => api<AdminUser[]>(`${A}/users`);
export const inviteUser = (u: { name: string; email: string; role: string; department: string }) => post<AdminUser>(`${A}/users`, u);
export const setUserAccess = (id: string, active: boolean) => post<AdminUser>(`${A}/users/${encodeURIComponent(id)}/access`, { active });
export const adminRoles = () => api<RoleRow[]>(`${A}/roles`);
export const updateUser = (id: string, u: { roles: string[]; groups: string[]; department: string }) =>
  api<AdminUser>(`${A}/users/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(u) });
export const businessRoles = () => api<BusinessRole[]>(`${A}/business-roles`);
export const saveBusinessRole = (r: Omit<BusinessRole, 'users'>) =>
  api<BusinessRole>(`${A}/business-roles/${encodeURIComponent(r.code)}`, { method: 'PUT', body: JSON.stringify(r) });
/** headUser: the head's username (AdminUser.id). */
export const saveDepartment = (d: { id: string | null; name: string; nameGu: string | null; headUser: string }) =>
  d.id ? api<Department>(`${A}/departments/${encodeURIComponent(d.id)}`, { method: 'PUT', body: JSON.stringify(d) }) : post<Department>(`${A}/departments`, d);
export const adminDepartments = () => api<Department[]>(`${A}/departments`);
export const adminPolicies = () => api<Policy[]>(`${A}/policies`);
export const savePolicies = (values: Record<string, number | boolean>) => api<Policy[]>(`${A}/policies`, { method: 'PUT', body: JSON.stringify(values) });
export const aiSettings = () => api<AiSettings>(`${A}/ai-settings`);
export const saveAiSettings = (s: Partial<AiSettings>) => api<AiSettings>(`${A}/ai-settings`, { method: 'PUT', body: JSON.stringify(s) });
export const policyPack = () => api<PolicyPack>(`${A}/policy-pack`);
export const savePolicyRule = (r: PolicyRule) => api<PolicyRule>(`${A}/policy-pack/${encodeURIComponent(r.code)}`, { method: 'PUT', body: JSON.stringify(r) });
export const slaCalendar = () => api<SlaCalendar>(`${A}/sla-calendar`);
export const saveSlaCalendar = (c: SlaCalendar) => api<SlaCalendar>(`${A}/sla-calendar`, { method: 'PUT', body: JSON.stringify(c) });
/** Admins read the admin feed; auditors read GET /api/v1/audit (SRS API table: ADMIN, AUDITOR). */
export const auditLog = (auditor = false) => api<AuditEvent[]>(auditor ? '/api/v1/audit' : `${A}/audit`);
