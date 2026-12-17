import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  adminDepartments, adminPolicies, adminRoles, adminStats, adminUsers, aiSettings, auditLog, fmtDateTime, inviteUser, roleLabel,
  saveAiSettings, savePolicies, setUserAccess,
  type AdminStats, type AdminUser, type AiSettings, type AuditEvent, type Department, type Policy, type RoleRow,
} from '../../core/api';
import { authMode } from '../../core/auth';
import { Session } from '../../core/session';
import { AlertComponent } from '../../shared/alert.component';
import { IconComponent } from '../../shared/icon.component';
import { LoadingComponent, errorText } from '../../shared/loading.component';
import { CountDirective, MagneticDirective, SpotlightDirective } from '../../shared/motion';

type Section = 'users' | 'departments' | 'policies' | 'ai' | 'audit';
const SECTIONS: { id: Section; label: string; icon: string; title: string; text: string }[] = [
  { id: 'users', label: 'Users & roles', icon: 'users', title: 'People and access', text: 'Who can sign in, what each person may do, and where they work.' },
  { id: 'departments', label: 'Departments', icon: 'building', title: 'Departments', text: 'Teams that own services, and how they are doing against time limits.' },
  { id: 'policies', label: 'SLA & policies', icon: 'clock', title: 'SLA & policies', text: 'Rules every workflow must follow before it can go live.' },
  { id: 'ai', label: 'AI settings', icon: 'ai', title: 'AI settings', text: 'How Forge AI drafts and changes workflows. The key itself is never shown.' },
  { id: 'audit', label: 'Audit log', icon: 'audit', title: 'Audit log', text: 'Every important action, who did it and when. Read-only.' },
];
const ROLE_PILL: Record<string, string> = { ADMIN: 'pill-bad', PROCESS_OWNER: 'pill-saffron', APPROVER: 'pill-violet', AUDITOR: 'pill-neutral' };
const AVATAR = ['#ffb86b', '#b7a4ff', '#4fd6ff', '#34e0a1', '#ff9fb3', '#ffcc4d'];

@Component({
  standalone: true,
  selector: 'ff-admin',
  imports: [RouterLink, AlertComponent, IconComponent, LoadingComponent, CountDirective, MagneticDirective, SpotlightDirective],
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
  protected readonly stats = signal<AdminStats | null>(null);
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
  protected readonly inviting = signal(false);
  protected readonly invite = signal({ name: '', email: '', role: 'PROCESS_OWNER', department: '' });
  protected readonly inviteError = signal<string | null>(null);
  protected readonly auditQuery = signal('');

  protected readonly shownUsers = computed(() => {
    const q = this.query().toLowerCase(), r = this.roleFilter();
    return (this.users() ?? []).filter((u) => (r === 'ALL' || u.roles.includes(r)) && (!q || `${u.name} ${u.email ?? ''} ${u.department ?? ''}`.toLowerCase().includes(q)));
  });
  protected readonly maxRoleUsers = computed(() => Math.max(1, ...this.roles().map((r) => r.users)));
  protected readonly shownAudit = computed(() => {
    const q = this.auditQuery().toLowerCase();
    return (this.audit() ?? []).filter((a) => !q || `${a.actor} ${a.action} ${a.target} ${a.detail ?? ''}`.toLowerCase().includes(q));
  });

  constructor() {
    adminStats().then((s) => this.stats.set(s)).catch((e) => this.fail(e));
    effect(() => {
      const s = this.section();
      untracked(() => this.load(s));
    }, { allowSignalWrites: true });
  }

  private fail(e: unknown) {
    this.unavailable.set(errorText(e, 'The admin service is not reachable.'));
  }

  private load(s: Section) {
    this.dirty.set(false);
    const run = <T>(p: Promise<T>, set: (v: T) => void) => p.then(set).catch((e) => this.fail(e));
    if (s === 'users') {
      run(adminUsers(), (u) => this.users.set(u));
      run(adminRoles(), (r) => this.roles.set(r));
      run(adminDepartments(), (d) => this.departments.set(d)); // for the Add user form
    }
    if (s === 'departments') run(adminDepartments(), (d) => this.departments.set(d));
    if (s === 'policies') run(adminPolicies(), (p) => this.policies.set(p));
    if (s === 'ai') run(aiSettings(), (a) => this.ai.set(a));
    if (s === 'audit') run(auditLog(), (a) => this.audit.set(a));
  }

  protected initials(n: string) { return n.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(); }
  protected color(i: number) { return AVATAR[i % AVATAR.length]; }
  protected pill(r: string) { return ROLE_PILL[r] ?? 'pill-info'; }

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

  protected setInvite(k: 'name' | 'email' | 'role' | 'department', v: string) { this.invite.update((i) => ({ ...i, [k]: v })); }

  protected async sendInvite(e: Event) {
    e.preventDefault();
    const i = this.invite();
    if (!i.name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(i.email.trim())) {
      this.inviteError.set('Enter a name and a valid email address.');
      return;
    }
    this.saving.set(true);
    this.inviteError.set(null);
    try {
      const u = await inviteUser({ ...i, name: i.name.trim(), email: i.email.trim() });
      this.users.update((list) => [u, ...(list ?? [])]);
      this.inviting.set(false);
      this.invite.set({ name: '', email: '', role: 'PROCESS_OWNER', department: '' });
      this.session.show({
        title: `${u.name} added`,
        text: authMode() === 'local' ? 'They can sign in now.' : 'Create their Keycloak account with the same email so they can sign in.',
      });
    } catch (err) {
      this.inviteError.set(errorText(err));
    } finally {
      this.saving.set(false);
    }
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
      this.ai.set(await saveAiSettings({ model: a.model, gujarati: a.gujarati, autoFix: a.autoFix, maxSteps: a.maxSteps }));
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
