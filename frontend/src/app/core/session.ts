import { Injectable, computed, signal } from '@angular/core';
import { getMe, listApprovals, listTasks, type Me, type VersionView } from './api';
import { currentMode, toggleMode } from './theme-mode';

export type Toast = { title: string; text?: string; bad?: boolean };

/** Who is signed in, plus small app-wide state (theme, counts, toasts, a just-created workflow). */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly me = signal<Me | null>(null);
  readonly loaded = signal(false);
  readonly dark = signal(currentMode() === 'dark');
  /** The version just drafted on the New workflow page, shown at once without another request. */
  readonly created = signal<VersionView | null>(null);
  /** A success message to show on the next page (e.g. after completing a task). */
  readonly notice = signal<string | null>(null);
  readonly toast = signal<Toast | null>(null);
  readonly taskCount = signal(0);
  readonly approvalCount = signal(0);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  readonly roles = computed(() => this.me()?.roles ?? []);
  readonly isOwner = computed(() => this.roles().includes('PROCESS_OWNER'));
  readonly isApprover = computed(() => this.roles().includes('APPROVER'));
  readonly isAdmin = computed(() => this.roles().includes('ADMIN'));
  readonly isAuditor = computed(() => this.roles().includes('AUDITOR'));
  /** Sees the workflow list: owners, approvers, admins, auditors. Everyone else starts at Services. */
  readonly isStaff = computed(() => ['PROCESS_OWNER', 'APPROVER', 'ADMIN', 'AUDITOR'].some((r) => this.roles().includes(r)));
  readonly displayName = computed(() => {
    const m = this.me();
    return m ? (m.name && m.name !== 'null' ? m.name : m.username) : '';
  });
  readonly initials = computed(() => this.displayName().split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase() || 'FF');

  constructor() {
    getMe()
      .then((m) => { this.me.set(m); this.refreshCounts(); })
      .catch(() => this.me.set(null))
      .finally(() => this.loaded.set(true));
  }

  /** Badge numbers in the sidebar and the bell. */
  refreshCounts() {
    listTasks().then((t) => this.taskCount.set(t.length)).catch(() => this.taskCount.set(0));
    if (this.isApprover()) listApprovals().then((a) => this.approvalCount.set(a.length)).catch(() => this.approvalCount.set(0));
  }

  toggleTheme(x = innerWidth - 40, y = 40) {
    this.dark.set(toggleMode(x, y) === 'dark');
  }

  show(t: Toast) {
    this.toast.set(t);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 4200);
  }

  takeNotice(): string | null {
    const n = this.notice();
    this.notice.set(null);
    return n;
  }
}
