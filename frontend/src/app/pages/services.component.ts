import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDate, listServices, myApplications, startService, type ApplicationItem, type LiveService } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { MagneticDirective, SpotlightDirective, confetti } from '../shared/motion';

/** Live services anyone signed in can apply for (FR-009), and where each of the user's applications is now. */
@Component({
  standalone: true,
  selector: 'ff-services',
  imports: [RouterLink, AlertComponent, IconComponent, LoadingComponent, MagneticDirective, SpotlightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .svc { padding: 22px; display: flex; flex-direction: column; gap: 14px; min-height: 200px; opacity: 0; animation: ff-up .7s var(--ease) forwards; animation-delay: calc(var(--i) * 80ms); }
    .svc .ic { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; color: #1b0d00;
      background: linear-gradient(135deg, #ffd27a, #ff9a3c); box-shadow: 0 14px 30px -12px rgba(255,154,60,.8); transition: transform .45s var(--spring); }
    .svc:hover .ic { transform: rotate(-10deg) scale(1.08); }
    .svc .btn { margin-top: auto; align-self: flex-start; }
    .app { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 16px; background: var(--panel-2); border: 1px solid var(--line); flex-wrap: wrap;
      transition: transform .35s var(--ease), border-color .3s; }
    .app:hover { transform: translateX(4px); border-color: var(--line-2); }
    .app .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--saffron); box-shadow: 0 0 0 0 var(--saffron); animation: ff-pulse 2s infinite; color: var(--saffron); flex: none; }
    .app.done .dot { background: var(--ok); animation: none; box-shadow: 0 0 10px var(--ok); }
  `,
  template: `
    <div class="stack">
      <div class="reveal">
        <h1 class="h1"><span class="grad">Citizen services</span></h1>
        <p class="sub">Apply for a live service, then follow your application here. <span class="gu" lang="gu">સેવા માટે અરજી કરો</span></p>
      </div>
      @if (started(); as s) {
        <ff-alert kind="success" title="Application {{ s }} started">Your first step is waiting in <a routerLink="/tasks" class="link">My tasks</a>.</ff-alert>
      }
      @if (error()) { <ff-alert kind="error" title="That didn't work">{{ error() }}</ff-alert> }

      @if (services(); as list) {
        <div class="grid-3">
          @for (s of list; track s.key; let i = $index) {
            <article class="card svc" [style.--i]="i" ffSpotlight ffTilt>
              <span class="ic"><ff-icon name="services" [size]="24" /></span>
              <div><h2 class="h2">{{ s.name }}</h2>@if (s.nameGu) { <p class="small gu" lang="gu" style="color:var(--saffron-2)">{{ s.nameGu }}</p> }</div>
              <span class="pill pill-ok" style="align-self:flex-start"><ff-icon name="bolt" [size]="12" />Live · v{{ s.version }}</span>
              <button type="button" class="btn btn-primary" ffMagnetic [disabled]="busy() !== null" (click)="start(s, $event)">
                @if (busy() === s.key) { <span class="spinner sm" aria-hidden="true"></span>Starting… } @else { Apply now<ff-icon class="nudge" name="arrow" /> }
              </button>
            </article>
          } @empty {
            <div class="card empty"><div class="orb"><ff-icon name="services" [size]="26" /></div><b class="h2">No live services yet</b>
              <p class="muted small">A workflow appears here once it is approved and made live.</p></div>
          }
        </div>
      } @else {
        <ff-loading label="Loading services" />
      }

      <section aria-labelledby="mine" class="stack reveal" style="--i:3;--gap:12px">
        <h2 id="mine" class="h2">My applications</h2>
        @if (apps(); as apps) {
          <ul class="stack" style="--gap:10px">
            @for (a of apps; track a.id) {
              <li class="app" [class.done]="a.finished">
                <span class="dot" aria-hidden="true"></span>
                <div class="grow"><b>{{ a.reference }}</b> <span class="muted small">· {{ a.processName }}</span><div class="tiny dim">Started {{ date(a.startedAt) }}</div></div>
                @if (a.finished) { <span class="pill pill-ok"><ff-icon name="check" [size]="12" [stroke]="3" />{{ a.where }}</span> }
                @else { <span class="pill pill-saffron"><ff-icon name="clock" [size]="12" />{{ a.where }}</span> }
              </li>
            } @empty {
              <li class="muted small">You haven't applied for anything yet.</li>
            }
          </ul>
        } @else {
          <div class="skeleton" style="height:80px" role="status" aria-label="Loading your applications"></div>
        }
      </section>
    </div>
  `,
})
export class ServicesComponent {
  private readonly session = inject(Session);
  protected readonly services = signal<LiveService[] | null>(null);
  protected readonly apps = signal<ApplicationItem[] | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly started = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly date = fmtDate;

  constructor() {
    listServices().then((s) => this.services.set(s)).catch((e) => { this.services.set([]); this.error.set(errorText(e)); });
    this.loadApps();
  }

  private loadApps() { myApplications().then((a) => this.apps.set(a)).catch(() => this.apps.set([])); }

  protected async start(s: LiveService, e: MouseEvent) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.busy.set(s.key);
    this.error.set(null);
    try {
      const r = await startService(s.key);
      this.started.set(r.reference);
      confetti(b.left + b.width / 2, b.top);
      this.loadApps();
      this.session.refreshCounts();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(null);
    }
  }
}
