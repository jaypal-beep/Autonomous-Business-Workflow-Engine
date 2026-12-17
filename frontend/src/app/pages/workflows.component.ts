import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { fmtAgo, fmtDate, listProcesses, type ProcessRow } from '../core/api';
import { Session } from '../core/session';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent } from '../shared/loading.component';
import { MagneticDirective } from '../shared/motion';
import { StatusTagComponent } from '../shared/tags.component';

type Filter = 'all' | 'progress' | 'review' | 'returned' | 'live' | 'retired';
type Sort = 'changed' | 'name' | 'stage';
type View = 'table' | 'cards';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'progress', label: 'In progress' }, { id: 'review', label: 'In review' },
  { id: 'returned', label: 'Returned' }, { id: 'live', label: 'Live' }, { id: 'retired', label: 'Retired' },
];
/** Position on the status trail Draft → Checked → Tested → In review → Live (UX 7.8). */
const STAGE: Record<string, number> = { DRAFT: 0, RETURNED: 0, CHECKED: 1, TESTED: 2, PENDING_APPROVAL: 3, APPROVED: 3, LIVE: 4, REPLACED: 4, RETIRED: 4 };
const TRAIL = ['Draft', 'Checked', 'Tested', 'In review', 'Live'];
/** Who acts next and what they do (UX 7.8 "Who acts next"). */
const NEXT: Record<string, { who: string; what: string; tone: string }> = {
  DRAFT: { who: 'Owner', what: 'Fix the checks', tone: 'owner' },
  CHECKED: { who: 'Owner', what: 'Run the test', tone: 'owner' },
  TESTED: { who: 'Owner', what: 'Send for approval', tone: 'owner' },
  RETURNED: { who: 'Owner', what: 'Fix and resend', tone: 'warn' },
  PENDING_APPROVAL: { who: 'Approver', what: 'Approve or return', tone: 'approver' },
  APPROVED: { who: 'Owner', what: 'Make it live', tone: 'owner' },
  LIVE: { who: '', what: 'In use by citizens', tone: 'done' },
  REPLACED: { who: '', what: 'Older version finishing', tone: 'done' },
  RETIRED: { who: '', what: 'No new applications', tone: 'done' },
};
/** Starter templates from the SRS; they open "Forge a workflow" pre-filled. */
const TEMPLATES = [
  { title: 'Trade licence', icon: 'building', n: 0 }, { title: 'Certificate issue', icon: 'user', n: 1 }, { title: 'Building permission', icon: 'flame', n: 2 }, { title: 'Grievance', icon: 'chat', n: 3 },
];
const VIEW_KEY = 'ff-wf-view';

/** All workflows (SRS S-02 / FR-016, UX sitemap 2.1): search, status and owner filters, sort, table or cards. */
@Component({
  standalone: true,
  selector: 'ff-workflows',
  imports: [RouterLink, IconComponent, LoadingComponent, MagneticDirective, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .count-h { font: 600 15px var(--f-display); color: var(--dim); margin-left: 10px; letter-spacing: -.01em; }

    /* Toolbar */
    .bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .search { position: relative; flex: 0 0 200px; }
    .search ff-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--dim); pointer-events: none; }
    .search input { width: 100%; height: 40px; padding: 0 36px 0 40px; border-radius: 12px; border: 1px solid var(--line-2); background: var(--panel);
      font: 400 13.5px var(--f-body); color: var(--text); outline: none; transition: border-color .25s, box-shadow .25s; }
    .search input:focus { border-color: var(--text); box-shadow: 0 0 0 4px var(--panel-3); }
    .search .x { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); width: 26px; height: 26px; border: 0; border-radius: 8px;
      background: var(--panel-3); color: var(--muted); display: grid; place-items: center; cursor: pointer; }
    .sel { height: 40px; padding: 0 30px 0 12px; border-radius: 12px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text);
      font: 500 13px var(--f-body); cursor: pointer; appearance: none;
      background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%);
      background-position: right 15px top 18px, right 10px top 18px; background-size: 5px 5px; background-repeat: no-repeat; }
    .head-acts { display: flex; align-items: center; gap: 10px; }
    .tools { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .tools .bar { flex: 0 0 auto; flex-wrap: nowrap; margin-left: auto; }
    @media (max-width: 1100px) { .tools .bar { width: 100%; margin-left: 0; } .search { flex: 1 1 auto; max-width: 420px; } }
    .views { display: inline-flex; padding: 3px; gap: 2px; border-radius: 12px; background: var(--panel); border: 1px solid var(--line-2); height: 42px; align-items: center; }
    .views button { width: 34px; height: 32px; border: 0; border-radius: 9px; background: transparent; color: var(--muted); display: grid; place-items: center; cursor: pointer; }
    .views button.on { background: var(--ink); color: var(--ink-text); }

    .tabs-s { display: flex; gap: 4px; flex-wrap: wrap; }
    .tabs-s button { height: 34px; padding: 0 8px 0 12px; border-radius: 99px; border: 1px solid var(--line-2); background: var(--panel); color: var(--muted);
      font: 500 13px var(--f-body); cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: background .25s, color .25s, border-color .25s; }
    .tabs-s button:hover { color: var(--text); border-color: var(--text); }
    .tabs-s button.on { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
    .tabs-s button span { font-size: 11.5px; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 99px; display: grid; place-items: center;
      background: var(--panel-3); color: var(--muted); }
    .tabs-s button.on span { background: rgba(255,255,255,.18); color: inherit; }
    :host-context(html[data-theme=dark]) .tabs-s button.on span { background: rgba(0,0,0,.12); }

    /* Table */
    .tw { padding: 10px 12px; }
    .wt td, .wt th { padding-left: 12px; padding-right: 12px; }
    .wt td { padding-top: 14px; padding-bottom: 14px; }
    .tw { padding: 10px 10px; }
    .wf-ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: #fff; flex: none; background: linear-gradient(150deg, #a891ff, #6a48f5); }
    .wf-ic.live { background: linear-gradient(150deg, #4fcf7f, #1e9a52); }
    .wf-ic.off { background: linear-gradient(150deg, #b9bfcc, #7d8596); }
    .wf-name { display: flex; align-items: center; gap: 12px; text-decoration: none; color: inherit; }
    .wf-name b { display: block; font-weight: 600; font-size: 13.5px; white-space: nowrap; }
    .wf-name small { font-size: 11.5px; color: var(--dim); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    tr:hover .wf-name b { text-decoration: underline; text-underline-offset: 3px; }
    .next { display: flex; flex-direction: column; gap: 2px; white-space: nowrap; }
    .next b { font-size: 13px; font-weight: 600; }
    .next small { font-size: 11.5px; color: var(--dim); display: inline-flex; align-items: center; gap: 6px; }
    .next small i { width: 7px; height: 7px; border-radius: 50%; background: var(--dim); }
    .next.owner small i { background: #7a5cff; } .next.approver small i { background: #ec6aa6; } .next.warn small i { background: #ff8a3d; }
    .next.warn b { color: var(--warn); } .next.done b { color: var(--muted); font-weight: 500; }
    .owner-c { display: flex; align-items: center; gap: 8px; white-space: nowrap; font-size: 13px; }
    .av { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font: 600 10px var(--f-display); color: #fff; flex: none;
      background: linear-gradient(150deg, #7db3ff, #2f6bff); }
    .av.me { background: linear-gradient(140deg, #ff9f5a, #ff6fa8 55%, #8b6cff); }
    .vers { display: flex; gap: 6px; }
    .v-chip { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 8px; background: var(--panel-2); border: 1px solid var(--line); white-space: nowrap; }
    .v-chip.live { color: var(--ok); background: var(--ok-bg); border-color: transparent; }
    .go { width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; color: var(--dim); transition: background .25s, color .25s, transform .35s var(--spring); }
    tr:hover .go, .wcard:hover .go { background: var(--ink); color: var(--ink-text); transform: translateX(2px); }
    tr.dim-row td { opacity: .7; }

    /* Cards: one fixed structure, so every card lines up. */
    .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 20px; align-items: stretch; }
    .wcard { display: flex; flex-direction: column; padding: 0; text-decoration: none; color: inherit; overflow: hidden; }
    .wcard:hover { transform: translateY(-3px); }
    .wcard .body { padding: 18px 18px 16px; display: flex; flex-direction: column; gap: 16px; flex: 1; }
    .wcard .hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .wcard .ttl b { display: block; font-size: 15.5px; font-weight: 600; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .wcard .ttl small { display: block; margin-top: 2px; font-size: 11.5px; color: var(--dim); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .prog .row-l { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; color: var(--dim); margin-bottom: 8px; }
    .prog .row-l b { color: var(--text); font-weight: 600; font-size: 12.5px; }
    .trail { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
    .trail i { height: 6px; border-radius: 99px; background: var(--panel-3); }
    .trail i.done { background: #22a35a; }
    .trail i.now { background: #7a5cff; }
    .trail i.back { background: #ff8a3d; }
    .info { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
    .info > div { padding: 10px 12px; min-width: 0; }
    .info > div + div { border-left: 1px solid var(--line); }
    .info .k { display: block; font-size: 11px; color: var(--dim); margin-bottom: 4px; }
    .info .v { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 6px; }
    .info .v .w { font-size: 11px; font-weight: 500; color: var(--dim); }
    .info .v.warn { color: var(--warn); } .info .v.done { color: var(--muted); font-weight: 500; }
    .wcard .ft { display: flex; align-items: center; gap: 10px; padding: 12px 18px; border-top: 1px solid var(--line); background: var(--panel-2);
      font-size: 12px; color: var(--muted); margin-top: auto; }
    .wcard .ft .who { min-width: 0; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; color: var(--text); }
    .wcard .ft time { white-space: nowrap; color: var(--dim); }

    /* Empty state */
    .empty-w { padding: 36px 24px; text-align: center; }
    .tpl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; max-width: 640px; margin: 20px auto 0; }
    .tpl a { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line-2); text-decoration: none; color: inherit;
      font-size: 13px; font-weight: 600; transition: border-color .25s, transform .3s var(--spring); }
    .tpl a:hover { border-color: var(--text); transform: translateY(-2px); }
    .tpl .ic { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--panel-2); flex: none; }
    @media (max-width: 640px) { .tpl { grid-template-columns: minmax(0, 1fr); } .tools .bar { flex-wrap: wrap; } .search { flex: 1 1 100%; max-width: none; } }
  `,
  template: `
    <div class="stack" style="--gap:20px">
      <div class="page-head">
        <h1 class="h1 reveal">Workflows @if (rows(); as all) { <span class="count-h">{{ all.length }}</span> }</h1>
        <div class="head-acts reveal" style="--i:1">
          <div class="views" role="group" aria-label="View">
            <button type="button" [class.on]="view() === 'table'" [attr.aria-pressed]="view() === 'table'" aria-label="Table view" title="Table" (click)="setView('table')"><ff-icon name="steps" [size]="16" /></button>
            <button type="button" [class.on]="view() === 'cards'" [attr.aria-pressed]="view() === 'cards'" aria-label="Card view" title="Cards" (click)="setView('cards')"><ff-icon name="overview" [size]="16" /></button>
          </div>
          @if (session.isOwner()) {
            <a routerLink="/new" class="btn btn-primary" ffMagnetic><ff-icon name="sparkle" [size]="16" />Forge a workflow</a>
          }
        </div>
      </div>

      <div class="tools reveal" style="--i:2">
        <div class="tabs-s" role="group" aria-label="Filter by status">
          @for (f of filters; track f.id) {
            <button type="button" [class.on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}<span>{{ count(f.id) }}</span></button>
          }
        </div>
        <div class="bar">
          <label class="search">
            <span class="sr-only">Search workflows</span>
            <ff-icon name="search" [size]="16" />
            <input type="search" placeholder="Search" [value]="search()" (input)="setSearch($any($event.target).value)" />
            @if (search()) { <button type="button" class="x" aria-label="Clear search" (click)="setSearch('')"><ff-icon name="close" [size]="13" /></button> }
          </label>
          @if (owners().length > 1) {
            <label><span class="sr-only">Owner</span>
              <select class="sel" [value]="owner()" (change)="owner.set($any($event.target).value)">
                <option value="">All owners</option>
                @if (session.isOwner()) { <option value="__me">Mine</option> }
                @for (o of owners(); track o) { <option [value]="o">{{ o }}</option> }
              </select>
            </label>
          }
          <label><span class="sr-only">Sort by</span>
            <select class="sel" [value]="sort()" (change)="sort.set($any($event.target).value)">
              <option value="changed">Last changed</option>
              <option value="name">Name A–Z</option>
              <option value="stage">Stage</option>
            </select>
          </label>
        </div>
      </div>

      @if (rows(); as all) {
        @if (!all.length) {
          <section class="card empty-w reveal" style="--i:3">
            <div class="empty" style="padding:0"><div class="orb"><ff-icon name="flows" [size]="26" /></div><b class="h2">No workflows yet</b></div>
            @if (session.isOwner()) {
              <div class="tpl">
                @for (t of templates; track t.n) {
                  <a routerLink="/new" [queryParams]="{ example: t.n }"><span class="ic"><ff-icon [name]="t.icon" [size]="16" /></span>{{ t.title }}</a>
                }
              </div>
            }
          </section>
        } @else if (!shown().length) {
          <section class="card empty-w reveal" style="--i:3">
            <div class="empty" style="padding:0"><div class="orb"><ff-icon name="search" [size]="24" /></div><b class="h2">No matches</b></div>
            <button type="button" class="btn btn-ghost btn-sm" style="margin-top:14px" (click)="reset()">Clear filters</button>
          </section>
        } @else if (view() === 'table') {
          <section class="card reveal" style="--i:3">
            <div class="table-wrap tw">
              <table class="table table-ink wt">
                <caption class="sr-only">Workflows with status, next step, owner, versions and dates</caption>
                <thead><tr><th>Workflow</th><th>Status</th><th>Next step</th><th>Owner</th><th>Versions</th><th>Last deployed</th><th>Changed</th><th><span class="sr-only">Open</span></th></tr></thead>
                <tbody>
                  @for (r of shown(); track r.key) {
                    <tr [class.dim-row]="r.status === 'RETIRED'">
                      <td><a class="wf-name" [routerLink]="['/w', r.key]"><span class="wf-ic" [class.live]="r.status === 'LIVE'" [class.off]="r.status === 'RETIRED'"><ff-icon [name]="icon(r)" [size]="17" /></span>
                        <span><b>{{ r.name }}</b><small>{{ r.key }}</small></span></a></td>
                      <td><ff-status-tag [status]="r.status" /></td>
                      <td><div [class]="'next ' + next(r).tone"><b>{{ next(r).what }}</b>@if (next(r).who) { <small><i></i>{{ next(r).who }}</small> }</div></td>
                      <td>@if (r.owner) { <span class="owner-c"><span class="av" [class.me]="isMe(r)">{{ initials(r.owner) }}</span>{{ isMe(r) ? 'You' : r.owner }}</span> } @else { <span class="dim">-</span> }</td>
                      <td><div class="vers"><span class="v-chip">v{{ r.latest_version ?? '-' }}</span>@if (r.live_version) { <span class="v-chip live">Live v{{ r.live_version }}</span> }</div></td>
                      <td class="small muted">{{ date(r.last_deployed_at) }}</td>
                      <td class="small muted" style="white-space:nowrap">{{ ago(r.updated_at) }}</td>
                      <td style="text-align:right"><a class="go" [routerLink]="['/w', r.key]" [attr.aria-label]="'Open ' + r.name"><ff-icon name="arrow" [size]="15" /></a></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        } @else {
          <div class="cards">
            @for (r of shown(); track r.key; let i = $index) {
              <a class="card wcard reveal" [style.--i]="3 + i" [routerLink]="['/w', r.key]">
                <div class="body">
                  <div class="hd">
                    <span class="wf-ic" [class.live]="r.status === 'LIVE'" [class.off]="r.status === 'RETIRED'"><ff-icon [name]="icon(r)" [size]="17" /></span>
                    <ff-status-tag [status]="r.status" />
                  </div>
                  <div class="ttl"><b [title]="r.name">{{ r.name }}</b><small>{{ r.key }}</small></div>
                  <div class="prog">
                    <div class="row-l"><span>Progress</span><b>{{ stageLabel(r) }}</b></div>
                    <div class="trail" aria-hidden="true">@for (s of trailSteps; track s; let j = $index) { <i [class]="dot(r, j)"></i> }</div>
                  </div>
                  <div class="info">
                    <div><span class="k">Next step@if (next(r).who) { · {{ next(r).who }} }</span>
                      <span [class]="'v ' + next(r).tone" [title]="next(r).what">{{ next(r).what }}</span></div>
                    <div><span class="k">Version</span>
                      <span class="v">v{{ r.latest_version ?? '-' }}@if (r.live_version) { <span class="v-chip live">Live v{{ r.live_version }}</span> }</span></div>
                  </div>
                </div>
                <div class="ft">
                  @if (r.owner) { <span class="av" [class.me]="isMe(r)">{{ initials(r.owner) }}</span><span class="who">{{ isMe(r) ? 'You' : r.owner }}</span> }
                  @else { <span class="who">-</span> }
                  <time [attr.datetime]="r.updated_at">{{ ago(r.updated_at) }}</time>
                  <span class="go"><ff-icon name="arrow" [size]="15" /></span>
                </div>
              </a>
            }
          </div>
        }
      } @else {
        <ff-loading label="Loading workflows" />
      }
    </div>
  `,
})
export class WorkflowsComponent {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly rows = signal<ProcessRow[] | null>(null);
  protected readonly filters = FILTERS;
  protected readonly templates = TEMPLATES;
  protected readonly trailSteps = TRAIL;
  protected readonly date = fmtDate;
  protected readonly ago = (iso: string) => fmtAgo(iso);

  protected readonly filter = signal<Filter>('all');
  protected readonly owner = signal('');
  protected readonly sort = signal<Sort>('changed');
  /** Saved choice; without one, phones start with cards and larger screens with the table. */
  protected readonly view = signal<View>((localStorage.getItem(VIEW_KEY) as View | null) ?? (innerWidth < 700 ? 'cards' : 'table'));
  /** Search text; starts from ?q= so the top-bar search lands here. */
  private readonly q = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((p) => (p.get('q') ?? '').trim())), { initialValue: '' });
  protected readonly search = signal('');

  protected readonly owners = computed(() => [...new Set((this.rows() ?? []).map((r) => r.owner).filter((o): o is string => !!o))].sort());

  private match(r: ProcessRow, f: Filter) {
    switch (f) {
      case 'progress': return ['DRAFT', 'CHECKED', 'TESTED'].includes(r.status);
      case 'review': return r.status === 'PENDING_APPROVAL' || r.status === 'APPROVED';
      case 'returned': return r.status === 'RETURNED';
      case 'live': return !!r.live_version && r.status !== 'RETIRED';
      case 'retired': return r.status === 'RETIRED';
      default: return true;
    }
  }
  /** Rows after search and owner filter (status tabs count from here). */
  private readonly base = computed(() => {
    const q = this.search().toLowerCase(), o = this.owner();
    return (this.rows() ?? []).filter((r) => (!q || r.name.toLowerCase().includes(q) || r.key.includes(q))
      && (!o || (o === '__me' ? this.isMe(r) : r.owner === o)));
  });
  protected readonly shown = computed(() => {
    const list = this.base().filter((r) => this.match(r, this.filter()));
    const s = this.sort();
    return list.sort((a, b) => s === 'name' ? a.name.localeCompare(b.name)
      : s === 'stage' ? (STAGE[a.status] ?? 0) - (STAGE[b.status] ?? 0) || a.name.localeCompare(b.name)
      : b.updated_at.localeCompare(a.updated_at));
  });
  protected count(f: Filter) { return this.base().filter((r) => this.match(r, f)).length; }

  protected next(r: ProcessRow) { return NEXT[r.status] ?? NEXT['DRAFT']; }
  /** "Step 2 of 5 · Checked", or the end state. */
  protected stageLabel(r: ProcessRow) {
    if (r.status === 'RETURNED') return 'Back to draft';
    if (r.status === 'RETIRED') return 'Retired';
    const at = STAGE[r.status] ?? 0;
    return at >= 4 ? 'Live' : `Step ${at + 1} of 5 · ${TRAIL[at]}`;
  }
  protected icon(r: ProcessRow) { return r.status === 'LIVE' ? 'bolt' : r.status === 'RETIRED' ? 'lock' : 'flows'; }
  protected isMe(r: ProcessRow) { return !!r.owner && r.owner === this.session.displayName(); }
  protected initials(n: string) { return n.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(); }
  /** Colour of each trail segment: done (green), current (violet), returned (orange). */
  protected dot(r: ProcessRow, j: number) {
    const at = STAGE[r.status] ?? 0;
    if (r.status === 'RETURNED') return j === 0 ? 'back' : '';
    if (r.status === 'LIVE' || r.status === 'REPLACED' || r.status === 'RETIRED') return 'done';
    return j < at ? 'done' : j === at ? 'now' : '';
  }

  protected setSearch(v: string) {
    this.search.set(v);
    this.router.navigate([], { queryParams: v.trim() ? { q: v.trim() } : {}, replaceUrl: true });
  }
  protected setView(v: View) { this.view.set(v); localStorage.setItem(VIEW_KEY, v); }
  protected reset() { this.setSearch(''); this.owner.set(''); this.filter.set('all'); }

  constructor() {
    // Follow ?q= from the top-bar search, without fighting the user's own typing.
    effect(() => { const q = this.q(); if (untracked(this.search).trim() !== q) this.search.set(q); }, { allowSignalWrites: true });
    listProcesses().then((r) => this.rows.set(r)).catch(() => this.rows.set([]));
  }
}
