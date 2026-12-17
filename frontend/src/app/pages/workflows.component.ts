import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { fmtDateTime, listProcesses, type ProcessRow } from '../core/api';
import { Session } from '../core/session';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent } from '../shared/loading.component';
import { MagneticDirective, SpotlightDirective } from '../shared/motion';
import { StatusTagComponent } from '../shared/tags.component';

type Filter = 'all' | 'live' | 'progress' | 'review';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'progress', label: 'In progress' }, { id: 'review', label: 'In review' },
];

@Component({
  standalone: true,
  selector: 'ff-workflows',
  imports: [RouterLink, IconComponent, LoadingComponent, MagneticDirective, SpotlightDirective, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .wf { padding: 20px; display: flex; flex-direction: column; gap: 14px; min-height: 170px; opacity: 0; animation: ff-up .7s var(--ease) forwards; animation-delay: calc(var(--i) * 60ms); }
    .wf .top { display: flex; align-items: flex-start; gap: 12px; }
    .wf .ic { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; color: #fff; flex: none;
      background: linear-gradient(135deg, #8b6cff, #4a3bd6); box-shadow: 0 10px 24px -10px rgba(139,108,255,.8); transition: transform .4s var(--spring); }
    .wf.live .ic { background: linear-gradient(135deg, #34e0a1, #129e6f); box-shadow: 0 10px 24px -10px rgba(52,224,161,.8); }
    .wf:hover .ic { transform: rotate(-8deg) scale(1.08); }
    .wf .go { margin-left: auto; color: var(--dim); transition: transform .35s var(--spring), color .3s; }
    .wf:hover .go { transform: translate(4px, -4px) rotate(-45deg); color: var(--saffron-2); }
    .meta { display: flex; gap: 16px; margin-top: auto; padding-top: 12px; border-top: 1px dashed var(--line); font-size: 12px; color: var(--dim); }
    .meta b { color: var(--text); font-weight: 600; }
    .new { border-style: dashed; display: grid; place-items: center; text-align: center; min-height: 170px; color: var(--muted); }
    .new .plus { width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; margin: 0 auto 10px; border: 1px dashed var(--line-2); transition: all .4s var(--spring); }
    .new:hover .plus { transform: rotate(90deg); border-color: var(--saffron); color: var(--saffron); box-shadow: 0 0 22px rgba(255,154,60,.4); }
  `,
  template: `
    <div class="stack">
      <div class="page-head">
        <div class="reveal">
          <h1 class="h1"><span class="grad">Workflows</span></h1>
          <p class="sub">Every service you have described, with its status and versions.@if (q()) { <span class="chip">Search: “{{ q() }}” <a routerLink="/workflows" aria-label="Clear search" class="link">×</a></span> }</p>
        </div>
        @if (session.isOwner()) {
          <a routerLink="/new" class="btn btn-primary reveal" style="--i:1" ffMagnetic><ff-icon name="sparkle" />Forge a workflow</a>
        }
      </div>

      <div class="segmented reveal" style="--i:2;align-self:flex-start" role="group" aria-label="Filter workflows">
        @for (f of filters; track f.id) {
          <button type="button" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }} · {{ count(f.id) }}</button>
        }
      </div>

      @if (rows(); as all) {
        <div class="grid-3">
          @for (r of shown(); track r.key; let i = $index) {
            <a class="card wf" [class.live]="r.status === 'LIVE'" [routerLink]="['/w', r.key]" [style.--i]="i" ffSpotlight ffTilt>
              <div class="top">
                <span class="ic"><ff-icon [name]="r.status === 'LIVE' ? 'bolt' : 'flows'" [size]="20" /></span>
                <div class="grow"><b class="h3">{{ r.name }}</b><div class="tiny dim">{{ r.key }}</div></div>
                <ff-icon class="go" name="arrow" />
              </div>
              <div class="row"><ff-status-tag [status]="r.status" />@if (r.live_version) { <span class="pill pill-ok">v{{ r.live_version }} live</span> }</div>
              <div class="meta"><span>Version <b>{{ r.latest_version ?? '-' }}</b></span><span>Changed <b>{{ when(r.updated_at) }}</b></span></div>
            </a>
          }
          @if (session.isOwner() && filter() === 'all' && !q()) {
            <a routerLink="/new" class="card new" ffSpotlight><div><div class="plus"><ff-icon name="plus" /></div><b>New workflow</b><p class="small">Describe a service in plain words</p></div></a>
          }
        </div>
        @if (!shown().length && !(session.isOwner() && filter() === 'all' && !q())) {
          <div class="card empty"><div class="orb"><ff-icon name="flows" [size]="26" /></div><b class="h2">Nothing here</b>
            <p class="muted small">{{ all.length ? 'No workflow matches this filter.' : 'When a process owner forges a workflow, it appears here.' }}</p></div>
        }
      } @else {
        <ff-loading label="Loading workflows" />
      }
    </div>
  `,
})
export class WorkflowsComponent {
  protected readonly session = inject(Session);
  protected readonly rows = signal<ProcessRow[] | null>(null);
  protected readonly filter = signal<Filter>('all');
  protected readonly filters = FILTERS;
  protected readonly when = fmtDateTime;
  protected readonly q = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((p) => (p.get('q') ?? '').trim())), { initialValue: '' });

  private match(r: ProcessRow, f: Filter) {
    if (f === 'live') return !!r.live_version;
    if (f === 'review') return r.status === 'PENDING_APPROVAL' || r.status === 'APPROVED';
    if (f === 'progress') return ['DRAFT', 'CHECKED', 'TESTED', 'RETURNED'].includes(r.status);
    return true;
  }
  private searched = computed(() => {
    const q = this.q().toLowerCase();
    return (this.rows() ?? []).filter((r) => !q || r.name.toLowerCase().includes(q) || r.key.includes(q));
  });
  protected readonly shown = computed(() => this.searched().filter((r) => this.match(r, this.filter())));
  protected count(f: Filter) { return this.searched().filter((r) => this.match(r, f)).length; }

  constructor() {
    listProcesses().then((r) => this.rows.set(r)).catch(() => this.rows.set([]));
  }
}
