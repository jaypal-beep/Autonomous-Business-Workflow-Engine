import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  adminDepartments, adminPolicies, adminRoles, adminUsers, aiSettings, auditLog, businessRoles, fmtAgo, fmtDateTime, inviteUser, roleLabel,
  policyPack, saveAiSettings, saveBusinessRole, saveDepartment, savePolicies, savePolicyRule, saveSlaCalendar, setUserAccess, slaCalendar, updateUser,
  type PolicyPack, type PolicyRule, type SlaCalendar,
  type AdminUser, type AiSettings, type AuditEvent, type BusinessRole, type Department, type Policy, type RoleRow,
} from '../../core/api';
import { authMode } from '../../core/auth';
import { Session } from '../../core/session';
import { AlertComponent } from '../../shared/alert.component';
import { IconComponent } from '../../shared/icon.component';
import { LoadingComponent, errorText } from '../../shared/loading.component';
import { MagneticDirective, SpotlightDirective } from '../../shared/motion';
import { roleColor } from '../../shared/runtime';

type Section = 'users' | 'departments' | 'policies' | 'ai' | 'audit';
const SECTIONS: { id: Section; label: string; icon: string; title: string; text: string }[] = [
  { id: 'users', label: 'Users & roles', icon: 'users', title: 'People and access', text: 'Who can sign in, what each person may do, and where they work.' },
  { id: 'departments', label: 'Departments', icon: 'building', title: 'Departments', text: 'Teams that own services, and how they are doing against time limits.' },
  { id: 'policies', label: 'SLA & policies', icon: 'clock', title: 'SLA & policies', text: 'Rules every workflow must follow before it can go live.' },
  { id: 'ai', label: 'AI settings', icon: 'ai', title: 'AI settings', text: 'How Forge AI drafts and changes workflows. The key itself is never shown.' },
  { id: 'audit', label: 'Audit log', icon: 'audit', title: 'Audit log', text: 'Every important action, who did it and when. Read-only.' },
];
const AVATAR = ['#7a5cff', '#2f7bf6', '#f08a24', '#e5508f', '#13a89e', '#22a35a'];
type Drawer = { kind: 'invite' } | { kind: 'user'; id: string } | { kind: 'role'; existing: boolean } | { kind: 'dept'; id: string | null };
type UserForm = { name: string; email: string; roles: string[]; groups: string[]; department: string };

@Component({
  standalone: true,
  selector: 'ff-admin',
  imports: [RouterLink, AlertComponent, IconComponent, LoadingComponent, MagneticDirective, SpotlightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.css',
})
export class AdminComponent {
  protected readonly session = inject(Session);
  protected readonly section = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => (p.get('section') ?? 'users') as Section)), { initialValue: 'users' as Section });
  protected readonly sections = SECTIONS;
  protected readonly info = computed(() => SECTIONS.find((s) => s.id === this.section()) ?? SECTIONS[0]);
  protected readonly when = fmtDateTime;
  protected readonly roleLabel = roleLabel;

  protected readonly unavailable = signal<string | null>(null);
  protected readonly loadTitle = computed(() => (this.section() === 'audit' ? "Couldn't load the audit log" : "Couldn't load Master admin"));
  protected readonly users = signal<AdminUser[] | null>(null);
  protected readonly roles = signal<RoleRow[]>([]);
  protected readonly departments = signal<Department[] | null>(null);
  protected readonly policies = signal<Policy[] | null>(null);
  protected readonly ai = signal<AiSettings | null>(null);
  protected readonly audit = signal<AuditEvent[] | null>(null);
  protected readonly saving = signal(false);
  protected readonly dirty = signal(false);

  protected readonly roleFilter = signal<string>('ALL');
  protected readonly query = signal('');
  protected readonly auditQuery = signal('');
  protected readonly ago = fmtAgo;
  protected readonly rc = roleColor;
  protected readonly tab = signal<'people' | 'roles' | 'access'>('people');
  protected readonly bRoles = signal<BusinessRole[]>([]);
  /** The role catalogue endpoint isn't on the server yet (handoff doc). */
  protected readonly noCatalogue = signal(false);

  // ───── SLA & policies (FR-015, UC-08 step 3, SRS §8.2) ─────
  protected readonly ptab = signal<'limits' | 'calendar' | 'pack'>('limits');
  protected readonly cal = signal<SlaCalendar | null>(null);
  protected readonly noCal = signal(false);
  protected readonly calDirty = signal(false);
  protected readonly hol = signal({ date: '', name: '' });
  protected readonly pack = signal<PolicyPack | null>(null);
  protected readonly noPack = signal(false);
  protected readonly activeRules = computed(() => (this.pack()?.rules ?? []).filter((r) => r.active).length);
  protected readonly weekDays = [1, 2, 3, 4, 5, 6, 0].map((n) => ({ n, short: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n] }));
  protected readonly models = ['gpt-4.1', 'gpt-4.1-mini'];

  // ───── Audit log (FR-013: filter, detail, export CSV) ─────
  protected readonly kinds = [
    { id: 'all', label: 'All' }, { id: 'flow', label: 'Workflows' }, { id: 'apps', label: 'Applications' }, { id: 'admin', label: 'Admin' },
  ] as const;
  protected readonly kind = signal<'all' | 'flow' | 'apps' | 'admin'>('all');
  protected readonly actor = signal('');
  protected readonly openEv = signal<number | null>(null);
  protected readonly actors = computed(() => [...new Set((this.audit() ?? []).map((a) => a.actor))].sort());
  protected readonly auditFacts = computed(() => {
    const l = this.audit() ?? [], d = new Date().toDateString();
    return { today: l.filter((a) => new Date(a.at).toDateString() === d).length, people: new Set(l.map((a) => a.actor)).size };
  });
  protected readonly drawer = signal<Drawer | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly uf = signal<UserForm>({ name: '', email: '', roles: [], groups: [], department: '' });
  protected readonly rf = signal<Omit<BusinessRole, 'users'>>({ code: '', nameEn: '', nameGu: '', active: true });
  protected readonly df = signal({ name: '', nameGu: '', head: '' });
  protected readonly drawerTitle = computed(() => {
    const d = this.drawer();
    return !d ? '' : d.kind === 'invite' ? 'Add user' : d.kind === 'user' ? 'Edit access' : d.kind === 'role' ? (d.existing ? 'Edit role' : 'Add role')
      : d.id ? 'Edit department' : 'Add department';
  });
  protected readonly userFacts = computed(() => {
    const u = this.users() ?? [];
    return { active: u.filter((x) => x.active).length, off: u.filter((x) => !x.active).length, empty: this.bRoles().filter((r) => r.active && !r.users).length };
  });
  protected readonly deptFacts = computed(() => {
    const d = this.departments() ?? [];
    return { officers: d.reduce((a, x) => a + x.officers, 0), live: d.reduce((a, x) => a + x.liveServices, 0),
      sla: this.avg(d.map((x) => x.slaMet).filter((x): x is number => x !== null)) };
  });

  protected readonly shownUsers = computed(() => {
    const q = this.query().toLowerCase(), r = this.roleFilter();
    return (this.users() ?? []).filter((u) => (r === 'ALL' || u.roles.includes(r)) && (!q || `${u.name} ${u.email ?? ''} ${u.department ?? ''}`.toLowerCase().includes(q)));
  });
  protected readonly shownAudit = computed(() => {
    const q = this.auditQuery().toLowerCase(), k = this.kind(), who = this.actor();
    return (this.audit() ?? []).filter((a) => (k === 'all' || this.kindOf(a) === k) && (!who || a.actor === who)
      && (!q || `${a.actor} ${a.action} ${a.target} ${a.detail ?? ''}`.toLowerCase().includes(q)));
  });

  constructor() {
    effect(() => {
      const s = this.section();
      untracked(() => this.load(s));
    }, { allowSignalWrites: true });
  }

  private fail(e: unknown) {
    this.unavailable.set(errorText(e, 'The admin service is not reachable.'));
  }

  protected load(s: Section) {
    this.dirty.set(false);
    const run = <T>(p: Promise<T>, set: (v: T) => void) => p.then(set).catch((e) => this.fail(e));
    if (s === 'users') { run(adminUsers(), (u) => this.users.set(u)); run(adminRoles(), (r) => this.roles.set(r)); businessRoles().then((r) => { this.bRoles.set(r); this.noCatalogue.set(false); }).catch(() => this.noCatalogue.set(true)); }
    if (s === 'users' || s === 'departments') run(adminDepartments(), (d) => this.departments.set(d));
    if (s === 'departments') run(adminUsers(), (u) => this.users.set(u));
    this.drawer.set(null);
    if (s === 'policies') {
      run(adminPolicies(), (p) => this.policies.set(p));
      this.calDirty.set(false);
      slaCalendar().then((c) => { this.cal.set(c); this.noCal.set(false); }).catch(() => this.noCal.set(true));
      policyPack().then((p) => { this.pack.set(p); this.noPack.set(false); }).catch(() => this.noPack.set(true));
    }
    if (s === 'ai') run(aiSettings(), (a) => this.ai.set(a));
    if (s === 'audit') run(auditLog(!this.session.isAdmin()), (a) => this.audit.set(a));
  }

  protected initials(n: string) { return n.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(); }
  private avg(v: number[]) { return v.length ? Math.round(v.reduce((a, x) => a + x, 0) / v.length) : null; }
  protected avatar(name: string) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AVATAR[h % AVATAR.length]; }
  protected tint(i: number) { return AVATAR[i % AVATAR.length]; }
  protected levelName(code: string) { return this.roles().find((r) => r.code === code)?.name ?? (code === 'ADMIN' ? 'Master admin' : roleLabel(code)); }
  protected roleName(code: string) { return this.bRoles().find((r) => r.code === code)?.nameEn ?? roleLabel(code); }

  // ───── Drawer: invite, edit a user's access (UC-08 step 2), add/edit a role (UC-08 step 1), add/edit a department ─────
  protected openInvite() { this.uf.set({ name: '', email: '', roles: ['PARTICIPANT'], groups: [], department: '' }); this.show({ kind: 'invite' }); }
  protected openUser(u: AdminUser) {
    this.uf.set({ name: u.name, email: u.email ?? '', roles: [...u.roles], groups: [...(u.groups ?? [])], department: u.department ?? '' });
    this.show({ kind: 'user', id: u.id });
  }
  protected openRole(r: BusinessRole | null) {
    this.rf.set(r ? { code: r.code, nameEn: r.nameEn, nameGu: r.nameGu ?? '', active: r.active } : { code: '', nameEn: '', nameGu: '', active: true });
    this.show({ kind: 'role', existing: !!r });
  }
  protected openDept(d: Department | null) {
    this.df.set({ name: d?.name ?? '', nameGu: d?.nameGu ?? '', head: d?.head ?? '' });
    this.show({ kind: 'dept', id: d?.id ?? null });
  }
  private show(d: Drawer) {
    this.formError.set(null); this.drawer.set(d);
    setTimeout(() => (document.querySelector('.drawer input:not([disabled]), .drawer button.pick') as HTMLElement | null)?.focus(), 60);
  }
  protected closeDrawer() { if (!this.saving()) this.drawer.set(null); }
  protected setUf(k: 'name' | 'email' | 'department', v: string) { this.uf.update((f) => ({ ...f, [k]: v })); }
  protected flip(k: 'roles' | 'groups', code: string) {
    this.uf.update((f) => ({ ...f, [k]: f[k].includes(code) ? f[k].filter((c) => c !== code) : [...f[k], code] }));
  }
  protected setRf<K extends keyof Omit<BusinessRole, 'users'>>(k: K, v: Omit<BusinessRole, 'users'>[K]) { this.rf.update((f) => ({ ...f, [k]: v })); }
  protected codeOf(v: string) { return v.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+/, '').slice(0, 40); }
  /** New roles get a code made from the name until the code is typed by hand. */
  protected nameRole(v: string, existing: boolean) {
    this.rf.update((f) => ({ ...f, nameEn: v, code: existing || (f.code && f.code !== this.codeOf(f.nameEn).replace(/_+$/, '')) ? f.code : this.codeOf(v).replace(/_+$/, '') }));
  }
  protected setDf(k: 'name' | 'nameGu' | 'head', v: string) { this.df.update((f) => ({ ...f, [k]: v })); }

  protected async saveDrawer(e: Event) {
    e.preventDefault();
    const d = this.drawer();
    if (!d) return;
    const bad = this.check(d);
    if (bad) { this.formError.set(bad); return; }
    this.saving.set(true); this.formError.set(null);
    try {
      if (d.kind === 'invite') {
        const f = this.uf();
        const u = await inviteUser({ name: f.name.trim(), email: f.email.trim(), role: f.roles[0], department: f.department });
        const full = await updateUser(u.id, { roles: f.roles, groups: f.groups, department: f.department }).catch(() => u);
        this.users.update((l) => [full, ...(l ?? [])]);
        this.recount([], f.groups);
        this.session.show({
          title: `${u.name} added`,
          text: authMode() === 'local' ? 'They can sign in now.' : 'Create their Keycloak account with the same email so they can sign in.',
        });
      } else if (d.kind === 'user') {
        const f = this.uf();
        const before = (this.users() ?? []).find((x) => x.id === d.id)?.groups ?? [];
        const u = await updateUser(d.id, { roles: f.roles, groups: f.groups, department: f.department });
        this.recount(before, f.groups);
        this.users.update((l) => (l ?? []).map((x) => (x.id === d.id ? { ...x, ...u } : x)));
        this.session.show({ title: `${f.name}'s access saved`, text: 'Recorded in the audit log.' });
      } else if (d.kind === 'role') {
        const f = this.rf();
        const saved = await saveBusinessRole({ ...f, nameEn: f.nameEn.trim(), nameGu: f.nameGu?.trim() || null });
        this.bRoles.update((l) => (l.some((x) => x.code === saved.code) ? l.map((x) => (x.code === saved.code ? saved : x)) : [...l, saved]));
        this.session.show({ title: `Role "${saved.nameEn}" saved`, text: 'Workflows are checked against it from now on.' });
      } else {
        const f = this.df();
        const headUser = (this.users() ?? []).find((u) => u.name === f.head)?.id ?? '';
        const saved = await saveDepartment({ id: d.id, name: f.name.trim(), nameGu: f.nameGu.trim() || null, headUser });
        this.departments.update((l) => (d.id ? (l ?? []).map((x) => (x.id === d.id ? { ...x, ...saved } : x)) : [...(l ?? []), saved]));
        this.session.show({ title: `${saved.name} saved` });
      }
      this.drawer.set(null);
    } catch (err) {
      this.formError.set(errorText(err));
    } finally {
      this.saving.set(false);
    }
  }

  /** Keep the role catalogue's people counts in step after a user's roles change. */
  private recount(before: string[], after: string[]) {
    this.bRoles.update((l) => l.map((r) => {
      const delta = (after.includes(r.code) ? 1 : 0) - (before.includes(r.code) ? 1 : 0);
      return delta ? { ...r, users: Math.max(0, r.users + delta) } : r;
    }));
  }

  private check(d: Drawer): string | null {
    if (d.kind === 'invite' || d.kind === 'user') {
      const f = this.uf();
      if (d.kind === 'invite' && (f.name.trim().length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim()))) return 'Enter a name and a valid work email.';
      if (!f.roles.length) return 'Choose at least one access level.';
    }
    if (d.kind === 'role') {
      const f = this.rf();
      if (f.nameEn.trim().length < 2) return 'Give the role a name.';
      if (!/^[A-Z][A-Z0-9_]{1,39}$/.test(f.code)) return 'Code: capital letters, digits and _ only, for example FIRE_OFFICER.';
      if (!d.existing && this.bRoles().some((r) => r.code === f.code)) return 'That code is already used.';
    }
    if (d.kind === 'dept') {
      const f = this.df();
      if (f.name.trim().length < 2) return 'Give the department a name.';
      if (!f.head) return 'Choose the head of department.';
    }
    return null;
  }

  protected async toggle(u: AdminUser) {
    const next = !u.active;
    this.users.update((list) => (list ?? []).map((x) => (x.id === u.id ? { ...x, active: next } : x)));
    try {
      await setUserAccess(u.id, next);
      this.session.show({ title: `${u.name} ${next ? 'can sign in again' : 'can no longer sign in'}`, text: 'Recorded in the audit log.' });
    } catch (e) {
      this.users.update((list) => (list ?? []).map((x) => (x.id === u.id ? { ...x, active: !next } : x)));
      this.session.show({ title: 'Access not changed', text: errorText(e), bad: true });
    }
  }

  protected clamp(v: number, min?: number, max?: number) { return Math.min(max ?? 999, Math.max(min ?? 0, Math.round(v) || 0)); }

  // Working calendar
  protected toggleDay(n: number) {
    this.cal.update((c) => c && { ...c, workingDays: c.workingDays.includes(n) ? c.workingDays.filter((d) => d !== n) : [...c.workingDays, n].sort() });
    this.calDirty.set(true);
  }
  protected addHoliday(e: Event) {
    e.preventDefault();
    const h = this.hol();
    if (!h.date || h.name.trim().length < 2) { this.session.show({ title: 'Choose a date and give the holiday a name', bad: true }); return; }
    if (this.cal()?.holidays.some((x) => x.date === h.date)) { this.session.show({ title: 'That date is already a holiday', bad: true }); return; }
    this.cal.update((c) => c && { ...c, holidays: [...c.holidays, { date: h.date, name: h.name.trim() }].sort((a, b) => a.date.localeCompare(b.date)) });
    this.hol.set({ date: '', name: '' });
    this.calDirty.set(true);
  }
  protected removeHoliday(date: string) {
    this.cal.update((c) => c && { ...c, holidays: c.holidays.filter((h) => h.date !== date) });
    this.calDirty.set(true);
  }
  protected async saveCalendar() {
    const c = this.cal();
    if (!c) return;
    if (!c.workingDays.length) { this.session.show({ title: 'Keep at least one working day', bad: true }); return; }
    this.saving.set(true);
    try {
      this.cal.set(await saveSlaCalendar(c));
      this.calDirty.set(false);
      this.session.show({ title: 'Working calendar saved', text: 'Time limits use it from now on.' });
    } catch (e) {
      this.session.show({ title: 'Not saved', text: errorText(e), bad: true });
    } finally {
      this.saving.set(false);
    }
  }
  protected dayNum(iso: string) { return new Date(iso + 'T00:00:00').getDate(); }
  protected monthOf(iso: string) { return new Date(iso + 'T00:00:00').toLocaleString('en-IN', { month: 'short' }); }

  // Policy pack: each change saves at once (versioned and audited on the server)
  protected async setRule(r: PolicyRule, change: Partial<PolicyRule>) {
    const next = { ...r, ...change };
    if (next.active === r.active && next.severity === r.severity) return;
    const put = (x: PolicyRule) => this.pack.update((p) => p && { ...p, rules: p.rules.map((y) => (y.code === x.code ? x : y)) });
    put(next);
    try {
      put(await savePolicyRule(next));
      this.session.show({ title: `${r.code} saved`, text: 'Drafts are checked again with it.' });
    } catch (e) {
      put(r);
      this.session.show({ title: 'Not saved', text: errorText(e), bad: true });
    }
  }

  // Audit helpers
  protected kindOf(a: AuditEvent): 'flow' | 'apps' | 'admin' {
    const t = `${a.action} ${a.target}`.toLowerCase();
    if (/application|task/.test(t)) return 'apps';
    if (/user|role|polic|setting|department|calendar|access|signed/.test(t)) return 'admin';
    return 'flow';
  }
  protected kindCount(k: string) { const l = this.audit() ?? []; return k === 'all' ? l.length : l.filter((a) => this.kindOf(a) === k).length; }
  protected kindColor(a: AuditEvent) {
    const t = a.action.toLowerCase();
    if (/reject|return|turned off|failed/.test(t)) return '#e5484d';
    if (/approv|made live|passed/.test(t)) return '#22a35a';
    return { flow: '#7a5cff', apps: '#2f7bf6', admin: '#f08a24' }[this.kindOf(a)];
  }
  protected time(iso: string) { return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }
  protected dateOf(iso: string) { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  protected exportCsv() {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['When', 'Who', 'What', 'On', 'Version', 'Note', 'IP address'],
      ...this.shownAudit().map((a) => [a.at, a.actor, a.action, a.target, a.version ?? '', a.detail ?? '', a.ip ?? ''])];
    const csv = '\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `flowforge-audit-${new Date().toISOString().slice(0, 10)}.csv` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected setPolicy(key: string, value: number | boolean) {
    this.policies.update((list) => (list ?? []).map((p) => (p.key === key ? { ...p, value } : p)));
    this.dirty.set(true);
  }

  protected async savePolicyChanges() {
    this.saving.set(true);
    try {
      const values = Object.fromEntries((this.policies() ?? []).map((p) => [p.key, p.value]));
      this.policies.set(await savePolicies(values));
      this.dirty.set(false);
      this.session.show({ title: 'Policies saved', text: 'New and changed workflows are checked against them.' });
    } catch (e) {
      this.session.show({ title: 'Not saved', text: errorText(e), bad: true });
    } finally {
      this.saving.set(false);
    }
  }

  protected setAi<K extends keyof AiSettings>(k: K, v: AiSettings[K]) {
    this.ai.update((a) => (a ? { ...a, [k]: v } : a));
    this.dirty.set(true);
  }

  protected async saveAi() {
    const a = this.ai();
    if (!a) return;
    this.saving.set(true);
    try {
      this.ai.set(await saveAiSettings({ model: a.model, gujarati: a.gujarati, autoFix: a.autoFix, maxSteps: a.maxSteps, temperature: a.temperature, timeoutSec: a.timeoutSec }));
      this.dirty.set(false);
      this.session.show({ title: 'AI settings saved' });
    } catch (e) {
      this.session.show({ title: 'Not saved', text: errorText(e), bad: true });
    } finally {
      this.saving.set(false);
    }
  }

  protected isBool(v: unknown): v is boolean { return typeof v === 'boolean'; }
  protected num(e: Event) { return Number((e.target as HTMLInputElement).value); }
  protected val(e: Event) { return (e.target as HTMLInputElement).value; }
}
