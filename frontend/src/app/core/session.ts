import { Injectable, computed, signal } from '@angular/core';
import { getMe, type Me, type VersionView } from './api';
import { currentMode, toggleMode } from './theme-mode';

/** Who is signed in, plus small app-wide state (theme, a just-created workflow, a one-time notice). */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly me = signal<Me | null>(null);
  readonly loaded = signal(false);
  readonly dark = signal(currentMode() === 'dark');
  /** Bumped on theme change so the diagram re-reads its token colours. */
  readonly themeKey = signal(0);
  /** The version just drafted on the New workflow page, shown at once without another request. */
  readonly created = signal<VersionView | null>(null);
  /** A success message to show on the next page (e.g. after completing a task). */
  readonly notice = signal<string | null>(null);

  readonly roles = computed(() => this.me()?.roles ?? []);
  readonly isOwner = computed(() => this.roles().includes('PROCESS_OWNER'));
  readonly isApprover = computed(() => this.roles().includes('APPROVER'));
  /** Sees the workflow list: owners, approvers, admins, auditors. Everyone else starts at Services. */
  readonly isStaff = computed(() => ['PROCESS_OWNER', 'APPROVER', 'ADMIN', 'AUDITOR'].some((r) => this.roles().includes(r)));

  constructor() {
    getMe().then((m) => this.me.set(m)).catch(() => this.me.set(null)).finally(() => this.loaded.set(true));
  }

  toggleTheme() {
    this.dark.set(toggleMode() === 'dark');
    this.themeKey.update((k) => k + 1);
  }

  takeNotice(): string | null {
    const n = this.notice();
    this.notice.set(null);
    return n;
  }
}
