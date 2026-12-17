import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { localPeople, localSignIn, type LocalPerson } from '../core/auth';

const ORDER = ['ADMIN', 'PROCESS_OWNER', 'APPROVER', 'AUDITOR', 'PARTICIPANT'];
const GROUP_NAME: Record<string, string> = {
  ADMIN: 'Master admin', PROCESS_OWNER: 'Process owners', APPROVER: 'Approvers', AUDITOR: 'Auditors', PARTICIPANT: 'Officers and applicants',
};
const label = (code: string) => code.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

/**
 * Local sign-in (the API runs with AUTH_MODE=Local, Development only): pick a person from the database, no password.
 * Bootstrapped on its own by main.ts before the app, so nothing else runs until someone is signed in.
 */
@Component({
  standalone: true,
  selector: 'ff-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: grid; place-items: center; min-height: 100vh; padding: 32px 16px; }
    .wrap { width: min(760px, 100%); }
    .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
    .logo { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: #fff; font-weight: 700;
            background: linear-gradient(135deg, #ff9a52, var(--saffron) 60%, #f0601a); }
    .people { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
    .person { display: flex; align-items: center; gap: 12px; text-align: left; width: 100%; padding: 12px 14px; cursor: pointer;
              border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: inherit; font: inherit;
              transition: border-color .2s, transform .2s, box-shadow .2s; }
    .person:hover:not(:disabled), .person:focus-visible { border-color: var(--saffron); transform: translateY(-1px); box-shadow: var(--shadow-s); }
    .person:disabled { opacity: .55; cursor: default; }
    .av { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 13px;
          background: rgba(127, 127, 127, .14); }
    .who { min-width: 0; }
    .who b, .who span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    h2 { margin: 18px 0 8px; }
  `,
  template: `
    <div class="wrap card card-pad stack" style="--gap:14px">
      <div class="brand"><span class="logo" aria-hidden="true">F</span><h1 class="h2">Sign in to FlowForge</h1></div>
      <div class="alert alert-warn small" role="note">
        Local development sign-in: no password, because Keycloak isn't running. The workflow service allows this only in Development.
      </div>
      @if (error(); as e) { <div class="alert alert-bad small" role="alert">{{ e }}</div> }
      @if (groups(); as list) {
        @for (g of list; track g.code) {
          <section [attr.aria-label]="g.name">
            <h2 class="eyebrow">{{ g.name }}</h2>
            <div class="people">
              @for (p of g.people; track p.username) {
                <button type="button" class="person" [disabled]="busy() !== null" (click)="pick(p)">
                  <span class="av" aria-hidden="true">{{ initials(p.name) }}</span>
                  <span class="who">
                    <b>{{ p.name }}</b>
                    <span class="small muted">{{ describe(p) }}</span>
                  </span>
                  @if (busy() === p.username) { <span class="spinner" aria-label="Signing in"></span> }
                </button>
              }
            </div>
          </section>
        } @empty {
          <p class="muted">Nobody can sign in. An admin can turn access back on in the database (app_user.active).</p>
        }
      } @else if (!error()) {
        <p class="muted" role="status">Loading people…</p>
      }
    </div>
  `,
})
export class SignInComponent {
  private readonly people = signal<LocalPerson[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);

  protected readonly groups = computed(() => {
    const list = this.people();
    if (!list) return null;
    const main = (p: LocalPerson) => ORDER.find((r) => p.roles.includes(r)) ?? 'PARTICIPANT';
    return ORDER.map((code) => ({ code, name: GROUP_NAME[code], people: list.filter((p) => main(p) === code) })).filter((g) => g.people.length);
  });

  constructor() {
    localPeople().then((p) => this.people.set(p)).catch((e: Error) => this.error.set(e.message));
  }

  protected initials(n: string) { return n.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(); }

  protected describe(p: LocalPerson) {
    const what = p.groups.length ? p.groups.map(label).join(', ') : p.roles.map(label).join(', ');
    return p.department ? `${what} · ${p.department}` : what;
  }

  protected async pick(p: LocalPerson) {
    this.busy.set(p.username);
    this.error.set(null);
    try {
      await localSignIn(p.username);
      window.location.reload();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not sign in.');
      this.busy.set(null);
    }
  }
}
