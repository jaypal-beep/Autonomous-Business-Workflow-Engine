import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { signOut } from '../core/auth';
import { Session } from '../core/session';
import { IconComponent } from './icon.component';

type Item = { link: string; label: string; icon: string; count?: number; exact?: boolean };

const ROLE_LABEL: Record<string, string> = {
  PROCESS_OWNER: 'Process owner', APPROVER: 'Approver', PARTICIPANT: 'Officer', ADMIN: 'Admin', AUDITOR: 'Auditor',
};

/** Left navigation. Each role sees only the places it can use; Master admin appears for ADMIN. */
@Component({
  standalone: true,
  selector: 'ff-sidebar',
  imports: [RouterLink, RouterLinkActive, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { height: 100vh; padding: 0 14px 14px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; scrollbar-width: none;
      background: var(--panel); border-right: 1px solid var(--line); }
    .top { display: flex; align-items: center; height: 72px; flex: none; padding: 0 8px; margin: 0 -14px 14px; padding-left: 22px; padding-right: 14px; border-bottom: 1px solid var(--line); }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: inherit; }
    .mark { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; background: var(--ink); flex: none;
      box-shadow: 0 8px 18px -10px rgba(15,18,30,.7); transition: transform .5s var(--spring); }
    .mark svg { width: 22px; height: 22px; }
    .brand:hover .mark { transform: rotate(-8deg) scale(1.06); }
    .brand:hover .wheel { animation-duration: 2.5s; }
    .wheel { transform-origin: 50% 50%; animation: ff-spin 20s linear infinite; }
    .brand b { font: 600 18px/1 var(--f-display); letter-spacing: -.03em; }
    .label { padding: 14px 12px 6px; font-size: 11.5px; color: var(--dim); font-weight: 500; }
    a.nav { position: relative; display: flex; align-items: center; gap: 11px; padding: 9px 12px; border-radius: 12px; color: var(--muted); text-decoration: none; font-weight: 500;
      transition: color .25s, background .25s, transform .3s var(--ease), box-shadow .3s; }
    a.nav ff-icon { transition: transform .35s var(--spring); }
    a.nav:hover { color: var(--text); background: var(--panel-2); }
    a.nav:hover ff-icon { transform: scale(1.12) rotate(-6deg); }
    a.nav.active { color: var(--ink-text); background: var(--ink); box-shadow: 0 10px 22px -12px rgba(15,18,30,.7); }
    a.nav.active:hover ff-icon { transform: none; }
    .count { margin-left: auto; font-size: 11px; font-weight: 600; min-width: 22px; text-align: center; padding: 1px 7px; border-radius: 99px; background: var(--ok-bg); color: var(--ok); }
    a.nav.active .count { background: rgba(255,255,255,.18); color: inherit; }
    :host-context(html[data-theme=dark]) a.nav.active .count { background: rgba(0,0,0,.12); }
    /* Profile: one row on a soft gradient card. */
    .me { margin-top: auto; flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 8px 10px 10px; border-radius: 16px;
      border: 1px solid var(--line);
      background: linear-gradient(120deg, rgba(255,179,107,.20), rgba(255,127,181,.18) 50%, rgba(139,108,255,.20)), var(--panel); }
    .avatar { position: relative; width: 38px; height: 38px; flex: none; border-radius: 12px; display: grid; place-items: center;
      font: 600 13px var(--f-display); color: #fff; background: linear-gradient(140deg, #ff9f5a, #ff6fa8 55%, #8b6cff); }
    .avatar::after { content: ""; position: absolute; right: -2px; bottom: -2px; width: 10px; height: 10px; border-radius: 50%; background: #22c55e; border: 2px solid var(--panel); }
    .who { min-width: 0; flex: 1; }
    .who b { font-size: 13px; font-weight: 600; display: block; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .who small { display: block; color: var(--muted); font-size: 11px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .out { width: 30px; height: 30px; flex: none; box-shadow: none; border-radius: 10px; background: transparent; border-color: transparent; }
    .out:hover { background: var(--panel); border-color: var(--line); }
    .out:hover { color: var(--red, #e5484d); }
    .close { display: none; margin-left: auto; }
    @media (max-width: 900px) { .close { display: grid; } }
  `,
  template: `
    <div class="top">
      <a routerLink="/" class="brand" aria-label="FlowForge home">
        <span class="mark" aria-hidden="true">
          <svg viewBox="0 0 40 40"><g class="wheel" stroke="#ff8a45" fill="none"><circle cx="20" cy="20" r="14" stroke-width="3"/>
            <g stroke-width="2.2"><line x1="20" y1="6" x2="20" y2="34"/><line x1="6" y1="20" x2="34" y2="20"/><line x1="10" y1="10" x2="30" y2="30"/><line x1="30" y1="10" x2="10" y2="30"/></g></g>
            <circle cx="20" cy="20" r="5" fill="#ff8a45"/></svg>
        </span>
        <b>FlowForge</b>
      </a>
      <button type="button" class="icon-btn close" aria-label="Close menu" (click)="closed.emit()"><ff-icon name="close" /></button>
    </div>

    <nav aria-label="Main" class="stack" style="--gap:2px">
      <p class="label">Workspace</p>
      @for (l of work(); track l.link) {
        <a class="nav" [routerLink]="l.link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!l.exact }" ariaCurrentWhenActive="page">
          <ff-icon [name]="l.icon" [size]="17" />{{ l.label }}
          @if (l.count) { <span class="count" [attr.aria-label]="l.count + ' waiting'">{{ l.count }}</span> }
        </a>
      }
      @if (session.isAdmin()) {
        <p class="label">Master admin</p>
        @for (l of admin; track l.link) {
          <a class="nav" [routerLink]="l.link" routerLinkActive="active" ariaCurrentWhenActive="page"><ff-icon [name]="l.icon" [size]="17" />{{ l.label }}</a>
        }
      }
      @if (!session.isAdmin() && session.isAuditor()) {
        <p class="label">Audit</p>
        <a class="nav" routerLink="/admin/audit" routerLinkActive="active" ariaCurrentWhenActive="page"><ff-icon name="audit" [size]="17" />Audit log</a>
      }
    </nav>

    @if (session.me()) {
      <div class="me">
        <span class="avatar" aria-hidden="true">{{ session.initials() }}</span>
        <span class="who"><b>{{ session.displayName() }}</b><small>{{ roleText() }}</small></span>
        <button type="button" class="icon-btn out" aria-label="Sign out" title="Sign out" (click)="signOut()"><ff-icon name="logout" [size]="16" /></button>
      </div>
    }
  `,
})
export class SidebarComponent {
  protected readonly session = inject(Session);
  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly work = computed<Item[]>(() => {
    const s = this.session;
    const list: Item[] = [];
    if (s.isStaff()) list.push({ link: '/', label: 'Overview', icon: 'overview', exact: true }, { link: '/workflows', label: 'Workflows', icon: 'flows' });
    if (s.isOwner()) list.push({ link: '/new', label: 'Forge a workflow', icon: 'sparkle' });
    if (s.isApprover()) list.push({ link: '/approvals', label: 'Approvals', icon: 'approve', count: s.approvalCount() });
    list.push({ link: '/tasks', label: 'My tasks', icon: 'tasks', count: s.taskCount() }, { link: '/services', label: 'Citizen services', icon: 'services' });
    return list;
  });

  protected readonly admin: Item[] = [
    { link: '/admin/users', label: 'Users & roles', icon: 'users' },
    { link: '/admin/departments', label: 'Departments', icon: 'building' },
    { link: '/admin/policies', label: 'SLA & policies', icon: 'clock' },
    { link: '/admin/ai', label: 'AI settings', icon: 'ai' },
    { link: '/admin/audit', label: 'Audit log', icon: 'audit' },
  ];

  protected readonly roleText = computed(() => this.session.roles().map((r) => ROLE_LABEL[r] ?? r).join(' · ') || 'Citizen');

  protected signOut() { signOut(); }
}
