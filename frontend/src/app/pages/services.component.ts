import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtAgo, fmtDate, getApplication, listServices, myApplications, roleLabel, startService,
  type ApplicationDetail, type ApplicationItem, type LiveService } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { roleColor } from '../shared/runtime';

const TINTS = ['#7a5cff', '#2f7bf6', '#f08a24', '#e5508f', '#13a89e', '#22a35a'];

/**
 * Citizen services (SRS FR-010.1, UC-07): start an application of a live workflow, and follow each of your
 * applications on its tracker (FR-010.4: done steps in green, the current step highlighted, who did what).
 */
@Component({
  standalone: true,
  selector: 'ff-services',
  imports: [RouterLink, AlertComponent, IconComponent, LoadingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sec-h { display: flex; align-items: center; gap: 10px; font: 600 17px var(--f-display); margin: 0 0 14px; }
    .sec-h span { font: 500 13px var(--f-body); color: var(--dim); }
    .svcs { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
    .svc { display: flex; flex-direction: column; gap: 14px; padding: 18px; border-radius: 20px; transition: border-color .2s; }
    .svc:hover { border-color: var(--line-2); }
    .svc .top { display: flex; align-items: center; justify-content: space-between; }
    .ic { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; flex: none; color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
    .live { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 99px; font-size: 12px; font-weight: 600; color: var(--ok); background: var(--ok-bg); }
    .live i { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 25%, transparent); }
    .svc h3 { font: 600 16px var(--f-display); margin: 0; }
    .svc .gu { font-size: 13px; color: var(--muted); margin-top: 2px; display: block; }
    .svc .btn { margin-top: auto; justify-content: center; }

    .apps { display: flex; flex-direction: column; gap: 12px; }
    .app { padding: 0; border-radius: 20px; overflow: hidden; }
    .row-a { display: flex; align-items: center; gap: 14px; padding: 16px 18px; flex-wrap: wrap; }
    .ref { font: 600 13px ui-monospace, SFMono-Regular, Menlo, monospace; }
    .nm { min-width: 0; flex: 1; }
    .nm small { display: block; font-size: 12.5px; color: var(--muted); margin-top: 2px; }
    .st { display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: 99px; font-size: 12.5px; font-weight: 600;
      background: color-mix(in srgb, #f08a24 10%, var(--panel)); color: #c2600f; white-space: nowrap; }
    .st i { width: 8px; height: 8px; border-radius: 50%; background: #f08a24; animation: pulse 1.8s infinite; }
    .st.done { background: var(--ok-bg); color: var(--ok); }
    :host-context(html[data-theme=dark]) .st:not(.done) { color: #ffb26b; }
    @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(240,138,36,.5); } 70% { box-shadow: 0 0 0 7px rgba(240,138,36,0); } 100% { box-shadow: 0 0 0 0 rgba(240,138,36,0); } }
    .toggle { display: inline-flex; align-items: center; gap: 6px; }
    .toggle ff-icon { transition: transform .3s var(--ease); }
    .toggle[aria-expanded="true"] ff-icon { transform: rotate(90deg); }

    .trk { border-top: 1px solid var(--line); background: var(--panel-2); padding: 24px 22px 20px; }
    .track { list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
    .track li { position: relative; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; padding: 0 6px; font-size: 13px; color: var(--dim); }
    .track li::before { content: ""; position: absolute; top: 17px; right: 50%; width: 100%; height: 2px; background: var(--line-2); }
    .track li:first-child::before { display: none; }
    .track li.done::before, .track li.now::before { background: var(--ok); }
    .track .dot { position: relative; z-index: 1; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--panel); border: 2px solid var(--line-2); color: var(--dim); font: 700 13px var(--f-display); }
    .track li.done { color: var(--text); }
    .track li.done .dot { background: var(--ok); border-color: var(--ok); color: #fff; }
    .track li.now { color: var(--text); font-weight: 600; }
    .track li.now .dot { border-color: #f08a24; color: #f08a24; box-shadow: 0 0 0 6px color-mix(in srgb, #f08a24 16%, transparent); }
    .track li > div { display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .track b { font-weight: inherit; line-height: 1.3; }
    .track small { font-size: 11.5px; color: var(--muted); font-weight: 400; }
    .track .rl { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--muted); font-weight: 400; }
    .track .rl i { width: 7px; height: 7px; border-radius: 2px; background: var(--c); }
    .hist { margin: 22px 0 0; padding: 16px 0 0; border-top: 1px dashed var(--line-2); list-style: none; display: flex; flex-direction: column; gap: 10px; }
    .hist li { display: flex; gap: 12px; font-size: 13px; align-items: baseline; }
    .hist time { flex: 0 0 120px; color: var(--dim); font-size: 12px; }
    .hist b { font-weight: 600; }
    @media (max-width: 700px) {
      .track { grid-auto-flow: row; grid-auto-columns: auto; gap: 14px; }
      .track li { flex-direction: row; text-align: left; gap: 12px; padding: 0; }
      .track li::before { display: none; }
      .track li > div { align-items: flex-start; }
      .hist time { flex-basis: 90px; }
    }
  `,
  template: `
    <div class="stack" style="--gap:28px">
      <div class="page-head reveal"><h1 class="h1">Citizen services</h1></div>
      @if (started(); as s) {
        <ff-alert kind="success" title="Application {{ s }} started">Your first step is waiting in <a routerLink="/tasks" class="link">My tasks</a>.</ff-alert>
      }
      @if (error()) { <ff-alert kind="error" title="That didn't work">{{ error() }}</ff-alert> }

      <section class="reveal" style="--i:1" aria-labelledby="svc-h">
        <h2 id="svc-h" class="sec-h">Apply for a service @if (services(); as l) { <span>{{ l.length }}</span> }</h2>
        @if (services(); as list) {
          <div class="svcs">
            @for (s of list; track s.key; let i = $index) {
              <article class="card svc" [style.--c]="tint(i)">
                <div class="top"><span class="ic"><ff-icon name="services" [size]="21" /></span><span class="live"><i></i>Live · v{{ s.version }}</span></div>
                <div><h3>{{ s.name }}</h3>@if (s.nameGu) { <span class="gu" lang="gu">{{ s.nameGu }}</span> }</div>
                <button type="button" class="btn btn-primary" [disabled]="busy() !== null" (click)="start(s)">
                  @if (busy() === s.key) { <span class="spinner sm" aria-hidden="true"></span>Starting… } @else { Apply<ff-icon class="nudge" name="arrow" /> }
                </button>
              </article>
            } @empty {
              <div class="card empty"><div class="orb"><ff-icon name="services" [size]="24" /></div><b class="h2">No live services yet</b></div>
            }
          </div>
        } @else {
          <ff-loading label="Loading services" />
        }
      </section>

      <section class="reveal" style="--i:2" aria-labelledby="mine">
        <h2 id="mine" class="sec-h">My applications @if (apps(); as a) { <span>{{ a.length }}</span> }</h2>
        @if (apps(); as apps) {
          <div class="apps">
            @for (a of apps; track a.id) {
              <article class="card app">
                <div class="row-a">
                  <span class="ic" [style.--c]="a.finished ? 'var(--ok)' : '#f08a24'"><ff-icon [name]="a.finished ? 'check' : 'clock'" [size]="19" /></span>
                  <div class="nm"><span class="ref">{{ a.reference }}</span><small>{{ a.processName }} · started {{ ago(a.startedAt) }}</small></div>
                  <span class="st" [class.done]="a.finished">@if (!a.finished) { <i></i> }{{ a.finished ? 'Done · ' + a.where : a.where }}</span>
                  <button type="button" class="btn btn-ghost btn-sm toggle" [attr.aria-expanded]="openId() === a.id" [attr.aria-controls]="'trk-' + a.id" (click)="toggle(a)">
                    Track<ff-icon name="chevron" [size]="14" /></button>
                </div>
                @if (openId() === a.id) {
                  <div class="trk" [id]="'trk-' + a.id">
                    @if (detail(); as d) {
                      <ol class="track" [attr.aria-label]="'Progress of ' + a.reference">
                        @for (s of d.steps; track s.id; let i = $index) {
                          <li [class.done]="s.status === 'done'" [class.now]="s.status === 'now'" [attr.aria-current]="s.status === 'now' ? 'step' : null">
                            <span class="dot">@if (s.status === 'done') { <ff-icon name="check" [size]="15" /> } @else { {{ i + 1 }} }</span>
                            <div>
                              <b>{{ s.name }}</b>
                              @if (s.role) { <span class="rl" [style.--c]="color(s.role)"><i></i>{{ role(s.role) }}</span> }
                              @if (s.status === 'done' && s.at) { <small>{{ date(s.at) }}</small> }
                            </div>
                          </li>
                        }
                      </ol>
                      @if (d.history.length) {
                        <ul class="hist" aria-label="History">
                          @for (h of d.history; track $index) { <li><time>{{ date(h.at) }}</time><span><b>{{ h.who }}</b> · {{ h.text }}</span></li> }
                        </ul>
                      }
                    } @else if (trackError()) {
                      <p class="small muted" style="margin:0">Now at: <b>{{ a.where }}</b></p>
                    } @else {
                      <div class="skeleton" style="height:70px" role="status" aria-label="Loading tracker"></div>
                    }
                  </div>
                }
              </article>
            } @empty {
              <div class="card empty"><div class="orb"><ff-icon name="steps" [size]="24" /></div><b class="h2">No applications yet</b></div>
            }
          </div>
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
  protected readonly openId = signal<string | null>(null);
  protected readonly detail = signal<ApplicationDetail | null>(null);
  protected readonly trackError = signal(false);
  protected readonly date = fmtDate;
  protected readonly ago = fmtAgo;
  protected readonly role = roleLabel;
  protected readonly color = roleColor;
  protected tint(i: number) { return TINTS[i % TINTS.length]; }

  constructor() {
    listServices().then((s) => this.services.set(s)).catch((e) => { this.services.set([]); this.error.set(errorText(e)); });
    this.loadApps();
  }

  private loadApps() { myApplications().then((a) => this.apps.set(a)).catch(() => this.apps.set([])); }

  /** Open one tracker at a time. Without the tracker endpoint, it falls back to the current step name. */
  protected async toggle(a: ApplicationItem) {
    if (this.openId() === a.id) { this.openId.set(null); return; }
    this.openId.set(a.id); this.detail.set(null); this.trackError.set(false);
    try {
      const d = await getApplication(a.id);
      if (this.openId() === a.id) this.detail.set(d);
    } catch {
      if (this.openId() === a.id) this.trackError.set(true);
    }
  }

  protected async start(s: LiveService) {
    this.busy.set(s.key);
    this.error.set(null);
    try {
      const r = await startService(s.key);
      this.started.set(r.reference);
      this.loadApps();
      this.session.refreshCounts();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(null);
    }
  }
}
