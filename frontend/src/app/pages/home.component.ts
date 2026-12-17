import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { fmtDateTime, getStatus, listProcesses, type ProcessRow, type Status } from '../core/api';
import { Session } from '../core/session';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent } from '../shared/loading.component';
import { CountDirective, MagneticDirective, SpotlightDirective } from '../shared/motion';
import { StatusTagComponent } from '../shared/tags.component';

const SYSTEMS: [string, string, string][] = [['database', 'Database', 'building'], ['workflowEngine', 'Workflow engine', 'flows'], ['aiService', 'Forge AI', 'ai']];
const JOURNEY = [
  { icon: 'chat', title: 'Describe', text: 'Explain the service in English or Gujarati.' },
  { icon: 'shield', title: 'Check', text: '12 rules check every step and path.' },
  { icon: 'beaker', title: 'Test', text: 'Sample applications run every route.' },
  { icon: 'approve', title: 'Approve', text: 'A second officer signs it off.' },
  { icon: 'rocket', title: 'Go live', text: 'Citizens apply; officers get tasks.' },
];

/** Overview for staff. Officers and citizens go straight to their tasks or services. */
@Component({
  standalone: true,
  selector: 'ff-home',
  imports: [RouterLink, IconComponent, LoadingComponent, CountDirective, MagneticDirective, SpotlightDirective, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .hero { padding: 30px 32px; overflow: hidden; }
    .hero::before { opacity: 1; }
    .hero h1 { max-width: 640px; }
    .hero .orbit { position: absolute; right: -60px; top: -60px; width: 300px; height: 300px; border-radius: 50%; border: 1px dashed var(--line-2); pointer-events: none; }
    .hero .orbit::after { content: ""; position: absolute; top: 50%; left: -6px; width: 12px; height: 12px; border-radius: 50%; background: var(--saffron); box-shadow: 0 0 18px var(--saffron); }
    .hero .orbit { animation: ff-spin 24s linear infinite; }
    .hero .orbit.two { width: 200px; height: 200px; right: 0; top: -10px; animation-duration: 16s; animation-direction: reverse; }
    .hero .orbit.two::after { background: var(--violet); box-shadow: 0 0 18px var(--violet); }
    .journey { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
    @media (max-width: 1000px) { .journey { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .j { padding: 16px; position: relative; }
    .j .n { position: absolute; right: 14px; top: 12px; font: 800 26px var(--f-display); color: var(--line-2); }
    .j .ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: rgba(255,154,60,.14); color: var(--saffron-2); margin-bottom: 10px; transition: transform .4s var(--spring); }
    .j:hover .ic { transform: rotate(-10deg) scale(1.1); }
    .wf { padding: 18px; display: flex; flex-direction: column; gap: 10px; }
    .wf .top { display: flex; align-items: center; gap: 12px; }
    .wf .ic { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; color: #fff; flex: none; background: linear-gradient(135deg, #8b6cff, #4a3bd6); }
    .wf.live .ic { background: linear-gradient(135deg, #34e0a1, #129e6f); }
    .wf .go { margin-left: auto; color: var(--dim); transition: transform .35s var(--spring), color .3s; }
    .wf:hover .go { transform: translateX(4px); color: var(--saffron-2); }
    .sys { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 14px; background: var(--panel-2); }
    .led { width: 9px; height: 9px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 0 var(--ok); animation: ff-pulse 2s infinite; color: var(--ok); margin-left: auto; }
    .led.down { background: var(--bad); color: var(--bad); }
  `,
  template: `
    @if (!session.loaded() || !session.isStaff()) {
      <ff-loading label="Opening FlowForge" />
    } @else {
      <div class="stack">
        <section class="card hero reveal" ffSpotlight>
          <span class="orbit" aria-hidden="true"></span><span class="orbit two" aria-hidden="true"></span>
          <p class="eyebrow">{{ greeting() }}, {{ session.displayName() }}</p>
          <h1 class="h1" style="margin-top:8px">Turn how a service works into a <span class="grad">live, checked workflow</span>.</h1>
          <p class="muted" style="margin-top:10px;max-width:560px">Describe it in plain words. FlowForge drafts it, checks it, tests it, and keeps every version, ready for approval.</p>
          <div class="row" style="margin-top:20px">
            @if (session.isOwner()) { <a routerLink="/new" class="btn btn-primary" ffMagnetic><ff-icon name="sparkle" />Forge a workflow<ff-icon class="nudge" name="arrow" /></a> }
            <a routerLink="/workflows" class="btn btn-ghost">See all workflows</a>
          </div>
        </section>

        <div class="grid-4">
          <a routerLink="/workflows" class="card stat reveal" style="--i:1" ffSpotlight ffTilt>
            <div class="k"><ff-icon name="flows" [size]="16" />Workflows</div><div class="v"><span [ffCount]="rows().length">0</span></div>
            <svg class="spark" viewBox="0 0 90 34" aria-hidden="true"><path pathLength="1" d="M0 28 L15 22 L30 25 L45 14 L60 17 L75 8 L90 10" fill="none" stroke="#ff9a3c" stroke-width="2"/></svg>
          </a>
          <a routerLink="/services" class="card stat reveal" style="--i:2" ffSpotlight ffTilt>
            <div class="k"><ff-icon name="bolt" [size]="16" />Live services</div><div class="v"><span [ffCount]="live()">0</span></div>
            <svg class="spark" viewBox="0 0 90 34" aria-hidden="true"><path pathLength="1" d="M0 30 L15 26 L30 22 L45 22 L60 14 L75 12 L90 8" fill="none" stroke="#34e0a1" stroke-width="2"/></svg>
          </a>
          <a [routerLink]="session.isApprover() ? '/approvals' : '/workflows'" class="card stat reveal" style="--i:3" ffSpotlight ffTilt>
            <div class="k"><ff-icon name="clock" [size]="16" />Waiting for approval</div><div class="v"><span [ffCount]="pending()">0</span></div>
            <svg class="spark" viewBox="0 0 90 34" aria-hidden="true"><path pathLength="1" d="M0 20 L30 20 L45 14 L90 14" fill="none" stroke="#ffcc4d" stroke-width="2"/></svg>
          </a>
          <a routerLink="/tasks" class="card stat reveal" style="--i:4" ffSpotlight ffTilt>
            <div class="k"><ff-icon name="tasks" [size]="16" />My tasks</div><div class="v"><span [ffCount]="session.taskCount()">0</span></div>
            <svg class="spark" viewBox="0 0 90 34" aria-hidden="true"><path pathLength="1" d="M0 24 L15 24 L30 16 L45 18 L60 10 L75 12 L90 6" fill="none" stroke="#8b6cff" stroke-width="2"/></svg>
          </a>
        </div>

        <section class="stack reveal" style="--i:5;--gap:12px" aria-labelledby="how">
          <h2 id="how" class="h2">From words to a live service</h2>
          <ol class="journey" style="list-style:none;padding:0">
            @for (j of journey; track j.title; let i = $index) {
              <li class="card j" ffSpotlight><span class="n" aria-hidden="true">0{{ i + 1 }}</span>
                <div class="ic"><ff-icon [name]="j.icon" /></div><b class="h3">{{ j.title }}</b><p class="small muted">{{ j.text }}</p></li>
            }
          </ol>
        </section>

        <section class="stack reveal" style="--i:6;--gap:12px" aria-labelledby="recent">
          <div class="row spread"><h2 id="recent" class="h2">Recent workflows</h2><a routerLink="/workflows" class="link small">View all</a></div>
          <div class="grid-3">
            @for (r of rows().slice(0, 6); track r.key) {
              <a class="card wf" [class.live]="r.status === 'LIVE'" [routerLink]="['/w', r.key]" ffSpotlight>
                <div class="top"><span class="ic"><ff-icon [name]="r.status === 'LIVE' ? 'bolt' : 'flows'" /></span>
                  <div class="grow"><b>{{ r.name }}</b><div class="tiny dim">v{{ r.latest_version ?? '-' }} · {{ when(r.updated_at) }}</div></div>
                  <ff-icon class="go" name="arrow" /></div>
                <div class="row"><ff-status-tag [status]="r.status" />@if (r.live_version) { <span class="pill pill-ok">v{{ r.live_version }} live</span> }</div>
              </a>
            } @empty {
              <p class="muted small">No workflows yet.</p>
            }
          </div>
        </section>

        <section class="card card-pad stack reveal" style="--i:7;--gap:12px" aria-labelledby="sys">
          <h2 id="sys" class="h3">System status</h2>
          <div class="grid-3">
            @for (c of systems; track c[0]) {
              <div class="sys"><ff-icon [name]="c[2]" /><span>{{ c[1] }}</span>
                <span class="small" [style.color]="up(c[0]) ? 'var(--ok)' : 'var(--bad)'" style="margin-left:auto">{{ up(c[0]) ? 'Working' : 'Not reachable' }}</span>
                <span class="led" [class.down]="!up(c[0])" style="margin-left:0" aria-hidden="true"></span></div>
            }
          </div>
        </section>
      </div>
    }
  `,
})
export class HomeComponent {
  protected readonly session = inject(Session);
  protected readonly rows = signal<ProcessRow[]>([]);
  protected readonly status = signal<Status | null>(null);
  protected readonly systems = SYSTEMS;
  protected readonly journey = JOURNEY;
  protected readonly when = fmtDateTime;
  protected readonly live = computed(() => this.rows().filter((r) => r.live_version).length);
  protected readonly pending = computed(() => this.rows().filter((r) => r.status === 'PENDING_APPROVAL').length);
  protected readonly greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
  protected up(k: string) { return this.status()?.[k] === 'UP'; }

  constructor() {
    const router = inject(Router);
    effect(() => {
      if (!this.session.loaded()) return;
      if (this.session.isStaff()) {
        listProcesses().then((r) => this.rows.set(r)).catch(() => this.rows.set([]));
        getStatus().then((s) => this.status.set(s)).catch(() => this.status.set(null));
        return;
      }
      const me = this.session.me();
      router.navigateByUrl(me?.groups.some((g) => g !== 'APPLICANT') ? '/tasks' : '/services', { replaceUrl: true });
    }, { allowSignalWrites: true });
  }
}
