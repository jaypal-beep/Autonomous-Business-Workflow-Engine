import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { keycloak } from '../core/auth';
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
    :host { position: sticky; top: 0; height: 100vh; padding: 22px 16px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto;
      border-right: 1px solid var(--line); background: linear-gradient(180deg, rgba(10,16,48,.78), rgba(5,8,26,.62)); backdrop-filter: blur(18px); z-index: 30; }
    :host-context(html[data-theme=light]) { background: linear-gradient(180deg, rgba(255,255,255,.9), rgba(244,246,253,.75)); }
    .brand { display: flex; align-items: center; gap: 12px; padding: 4px 10px 20px; text-decoration: none; color: inherit; }
    .brand svg { width: 36px; height: 36px; filter: drop-shadow(0 0 12px rgba(255,154,60,.5)); }
    .brand .wheel { transform-origin: 50% 50%; animation: ff-spin 18s linear infinite; }
    .brand:hover .wheel { animation-duration: 3s; }
    .brand b { font: 800 19px/1 var(--f-display); letter-spacing: -.02em; display: block; }
    .brand small { display: block; font-size: 10.5px; color: var(--dim); letter-spacing: .14em; text-transform: uppercase; margin-top: 5px; }
    .label { padding: 16px 12px 6px; }
    a.nav { position: relative; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px; color: var(--muted); text-decoration: none;
      transition: color .25s, background .25s, transform .25s var(--ease); }
    a.nav ff-icon { transition: transform .35s var(--spring); }
    a.nav:hover { color: var(--text); background: rgba(139,108,255,.08); transform: translateX(3px); }
    a.nav:hover ff-icon { transform: scale(1.15) rotate(-6deg); }
    a.nav.active { color: var(--text); background: linear-gradient(90deg, rgba(255,154,60,.16), rgba(139,108,255,.06)); box-shadow: inset 0 0 0 1px rgba(255,154,60,.24); }
    a.nav.active::before { content: ""; position: absolute; left: -16px; top: 8px; bottom: 8px; width: 3px; border-radius: 3px; background: var(--saffron); box-shadow: 0 0 14px var(--saffron); }
    a.nav.admin { color: var(--violet-2); }
    a.nav.admin.active, a.nav.admin:hover { color: var(--text); }
    .count { margin-left: auto; font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 99px; background: rgba(255,154,60,.18); color: var(--saffron-2); }
    .me { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel-2); }
    .me .who { min-width: 0; flex: 1; }
    .me b { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .me small { display: block; color: var(--dim); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .avatar { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; font: 700 12px var(--f-display); color: #0a0f2a; flex: none;
      background: conic-gradient(from 200deg, #ff9a3c, #8b6cff, #4fd6ff, #ff9a3c); }
    .out { width: 34px; height: 34px; }
    .close { display: none; margin-left: auto; }
    @media (max-width: 900px) { .close { display: grid; } }
  `,
  template: `
    <div class="row" style="--gap:0">
      <a routerLink="/" class="brand" aria-label="FlowForge home">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <defs><linearGradient id="ffbrand" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc07a"/><stop offset=".6" stop-color="#ff9a3c"/><stop offset="1" stop-color="#8b6cff"/></linearGradient></defs>
          <g class="wheel"><circle cx="20" cy="20" r="16" fill="none" stroke="url(#ffbrand)" stroke-width="2.4"/>
            <g stroke="url(#ffbrand)" stroke-width="1.6"><line x1="20" y1="4" x2="20" y2="36"/><line x1="4" y1="20" x2="36" y2="20"/><line x1="8.7" y1="8.7" x2="31.3" y2="31.3"/><line x1="31.3" y1="8.7" x2="8.7" y2="31.3"/></g></g>
          <circle cx="20" cy="20" r="5" fill="url(#ffbrand)"/>
        </svg>
        <span><b>FlowForge</b><small>Workflow engine</small></span>
      </a>
      <button type="button" class="icon-btn close" aria-label="Close menu" (click)="closed.emit()"><ff-icon name="close" /></button>
    </div>

    <nav aria-label="Main" class="stack" style="--gap:2px">
      <p class="eyebrow label">Workspace</p>
      @for (l of work(); track l.link) {
        <a class="nav" [routerLink]="l.link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!l.exact }" ariaCurrentWhenActive="page">
          <ff-icon [name]="l.icon" />{{ l.label }}
          @if (l.count) { <span class="count" [attr.aria-label]="l.count + ' waiting'">{{ l.count }}</span> }
        </a>
      }
      @if (session.isAdmin()) {
        <p class="eyebrow label">Master admin</p>
        @for (l of admin; track l.link) {
          <a class="nav admin" [routerLink]="l.link" routerLinkActive="active" ariaCurrentWhenActive="page"><ff-icon [name]="l.icon" />{{ l.label }}</a>
        }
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

  protected signOut() { keycloak.logout({ redirectUri: window.location.origin }); }
}
