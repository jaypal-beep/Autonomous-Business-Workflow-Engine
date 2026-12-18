import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { claimTask, fmtAgo, listTasks, roleLabel, type TaskItem } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { roleColor, timeLeft, urgency } from '../shared/runtime';

type Filter = 'all' | 'mine' | 'team' | 'overdue';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'mine', label: 'Assigned to me' }, { id: 'team', label: 'To claim' }, { id: 'overdue', label: 'Overdue' },
];

/**
 * Task inbox (SRS FR-010.2, S-07, UX UF-06): tasks for the user's roles, sorted by SLA risk, with a countdown,
 * claim for team tasks, and open to complete.
 */
@Component({
  standalone: true,
  selector: 'ff-tasks',
  imports: [RouterLink, AlertComponent, IconComponent, LoadingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .facts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
    .fact { display: flex; align-items: center; gap: 14px; padding: 16px; }
    .fi { width: 42px; height: 42px; border-radius: 13px; display: grid; place-items: center; flex: none; color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
    .fact b { display: block; font: 700 22px var(--f-display); line-height: 1.1; }
    .fact span { font-size: 12.5px; color: var(--muted); }
    @media (max-width: 900px) { .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

    .tools { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .tabs-s { display: flex; gap: 4px; flex-wrap: wrap; }
    .tabs-s button { height: 34px; padding: 0 8px 0 12px; border-radius: 99px; border: 1px solid var(--line-2); background: var(--panel); color: var(--muted);
      font: 500 13px var(--f-body); cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: background .25s, color .25s, border-color .25s; }
    .tabs-s button:hover { color: var(--text); border-color: var(--text); }
    .tabs-s button.on { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
    .tabs-s button span { font-size: 11.5px; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 99px; display: grid; place-items: center; background: var(--panel-3); color: var(--muted); }
    .tabs-s button.on span { background: rgba(255,255,255,.18); color: inherit; }
    .search { position: relative; margin-left: auto; flex: 0 0 240px; }
    .search ff-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--dim); pointer-events: none; }
    .search input { width: 100%; height: 40px; padding: 0 14px 0 40px; border-radius: 12px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text); font: 13.5px var(--f-body); outline: none; }
    .search input:focus { border-color: var(--text); box-shadow: 0 0 0 4px var(--panel-3); }
    @media (max-width: 760px) { .search { flex: 1 1 100%; margin-left: 0; } }

    .tt td, .tt th { padding-left: 12px; padding-right: 12px; }
    .tt td { padding-top: 14px; padding-bottom: 14px; vertical-align: middle; }
    .tt tbody tr { cursor: pointer; transition: background .2s; }
    .tt tbody tr:hover { background: var(--panel-2); }
    .tt tr.late td:first-child { box-shadow: inset 3px 0 0 var(--bad); }
    .nm { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; flex: none; color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
    .nm b { display: block; font-weight: 600; white-space: nowrap; }
    .nm small { font-size: 12.5px; color: var(--muted); }
    .ref { font: 500 12.5px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); white-space: nowrap; }
    .who { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; white-space: nowrap; }
    .av { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font: 700 10.5px var(--f-display); color: #fff; background: var(--ink); }
    .team { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; padding: 4px 10px; border-radius: 99px; border: 1px dashed var(--line-2); color: var(--muted); white-space: nowrap; }
    .team i { width: 8px; height: 8px; border-radius: 3px; background: var(--c); }
    .left { min-width: 130px; }
    .left b { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; white-space: nowrap; }
    .left .bar { height: 4px; border-radius: 99px; background: var(--panel-3); margin-top: 6px; overflow: hidden; }
    .left .bar i { display: block; height: 100%; border-radius: inherit; background: var(--ok); }
    .left.warn b { color: #c2600f; } .left.warn .bar i { background: #f08a24; }
    .left.bad b { color: var(--bad); } .left.bad .bar i { background: var(--bad); }
    .left.none b { color: var(--dim); font-weight: 500; }
    .ago { font-size: 12.5px; color: var(--muted); white-space: nowrap; }
    .act { text-align: right; white-space: nowrap; }
    @media (max-width: 1280px) { .c-ago { display: none; } }
    .go { width: 32px; height: 32px; border-radius: 50%; display: inline-grid; place-items: center; color: var(--dim); transition: transform .25s var(--ease), color .2s; }
    tr:hover .go { color: var(--text); transform: translateX(3px); }

    @media (max-width: 760px) {
      .tt thead { display: none; }
      .tt, .tt tbody, .tt tr, .tt td { display: block; width: 100%; }
      .tt tr { position: relative; padding: 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel); margin-bottom: 10px; }
      .tt td { padding: 4px 0 !important; border: 0 !important; }
      .tt td.c-ref, .tt td.c-ago { display: none; }
      .tt td.act { position: absolute; right: 12px; top: 14px; width: auto; }
      .tt tr.late td:first-child { box-shadow: none; }
    }
  `,
  template: `
    <div class="stack" style="--gap:20px">
      <div class="page-head reveal">
        <h1 class="h1">My tasks @if (rows(); as r) { <span class="dim" style="font-weight:500">{{ r.length }}</span> }</h1>
      </div>
      @if (notice) { <ff-alert kind="success" title="Done">{{ notice }}</ff-alert> }
      @if (error()) { <ff-alert kind="error" title="That didn't work">{{ error() }}</ff-alert> }

      @if (rows(); as all) {
        @if (all.length) {
        <div class="facts reveal" style="--i:1">
          <div class="card fact" style="--c:#7a5cff"><span class="fi"><ff-icon name="tasks" [size]="19" /></span><div><b>{{ all.length }}</b><span>Open</span></div></div>
          <div class="card fact" style="--c:#e5484d"><span class="fi"><ff-icon name="clock" [size]="19" /></span><div><b>{{ count().overdue }}</b><span>Overdue</span></div></div>
          <div class="card fact" style="--c:#f08a24"><span class="fi"><ff-icon name="bolt" [size]="19" /></span><div><b>{{ count().soon }}</b><span>Due in 24 h</span></div></div>
          <div class="card fact" style="--c:#2f7bf6"><span class="fi"><ff-icon name="users" [size]="19" /></span><div><b>{{ count().team }}</b><span>To claim</span></div></div>
        </div>

        <div class="tools reveal" style="--i:2">
          <div class="tabs-s" role="group" aria-label="Show">
            @for (f of filters; track f.id) {
              <button type="button" [class.on]="filter() === f.id" [attr.aria-pressed]="filter() === f.id" (click)="filter.set(f.id)">{{ f.label }}<span>{{ tally(f.id) }}</span></button>
            }
          </div>
          <label class="search"><ff-icon name="search" [size]="16" /><input type="search" placeholder="Search" aria-label="Search tasks" [value]="q()" (input)="q.set($any($event.target).value)" /></label>
        </div>
        }

        <div class="card reveal" style="--i:3;padding:8px">
          @if (shown().length) {
            <div class="table-wrap">
              <table class="table table-ink tt">
                <thead><tr><th>Task</th><th>Reference</th><th>Who</th><th>Time left</th><th class="c-ago">Received</th><th><span class="sr-only">Action</span></th></tr></thead>
                <tbody>
                  @for (t of shown(); track t.item.id) {
                    <tr [class.late]="t.left.tone === 'bad'" (click)="open(t.item)">
                      <td><div class="nm"><span class="ic" [style.--c]="t.color"><ff-icon [name]="t.left.tone === 'bad' ? 'clock' : 'tasks'" [size]="17" /></span>
                        <div style="min-width:0"><b>{{ t.item.name }}</b><small>{{ t.item.processName }}</small></div></div></td>
                      <td class="c-ref"><span class="ref">{{ t.item.reference }}</span></td>
                      <td>
                        @if (t.item.assignee) { <span class="who"><span class="av">{{ initials() }}</span>You</span> }
                        @else { <span class="team" [style.--c]="t.color"><i></i>{{ role(t.item.role) }} team</span> }
                      </td>
                      <td><div class="left" [class]="'left ' + t.left.tone"><b>{{ t.left.text }}</b>@if (t.left.tone !== 'none') { <div class="bar"><i [style.width.%]="t.left.pct"></i></div> }</div></td>
                      <td class="c-ago"><span class="ago">{{ ago(t.item.createdAt) }}</span></td>
                      <td class="act">
                        @if (!t.item.assignee) {
                          <button type="button" class="btn btn-primary btn-sm" [disabled]="claiming() === t.item.id" (click)="claim(t.item, $event)">{{ claiming() === t.item.id ? 'Claiming…' : 'Claim' }}</button>
                        } @else {
                          <a class="go" [routerLink]="['/tasks', t.item.id]" [attr.aria-label]="'Open ' + t.item.name" (click)="$event.stopPropagation()"><ff-icon name="arrow" [size]="16" /></a>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else if (all.length) {
            <div class="empty"><div class="orb"><ff-icon name="search" [size]="24" /></div><b class="h2">No matches</b>
              <button type="button" class="btn btn-ghost btn-sm" (click)="filter.set('all'); q.set('')">Clear filters</button></div>
          } @else {
            <div class="empty"><div class="orb"><ff-icon name="check" [size]="24" /></div><b class="h2">All caught up</b>
              <a routerLink="/services" class="btn btn-ghost btn-sm">Citizen services</a></div>
          }
        </div>
      } @else if (!error()) {
        <ff-loading label="Loading tasks" />
      }
    </div>
  `,
})
export class TasksComponent {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly filters = FILTERS;
  protected readonly rows = signal<TaskItem[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly filter = signal<Filter>('all');
  protected readonly q = signal('');
  protected readonly claiming = signal<string | null>(null);
  protected readonly notice = this.session.takeNotice();
  protected readonly role = roleLabel;
  protected readonly ago = fmtAgo;
  protected readonly initials = computed(() => (this.session.me()?.name ?? '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase());

  private readonly enriched = computed(() => (this.rows() ?? [])
    .map((item) => ({ item, left: timeLeft(item.dueAt, item.createdAt), color: roleColor(item.role) }))
    .sort((a, b) => urgency(a.item.dueAt) - urgency(b.item.dueAt)));
  protected readonly count = computed(() => {
    const r = this.enriched();
    return { overdue: r.filter((t) => t.left.tone === 'bad').length, soon: r.filter((t) => t.left.tone === 'warn').length, team: r.filter((t) => !t.item.assignee).length };
  });
  private match(f: Filter, t: { item: TaskItem; left: { tone: string } }) {
    return f === 'all' || (f === 'mine' && !!t.item.assignee) || (f === 'team' && !t.item.assignee) || (f === 'overdue' && t.left.tone === 'bad');
  }
  protected tally(f: Filter) { return this.enriched().filter((t) => this.match(f, t)).length; }
  protected readonly shown = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.enriched().filter((t) => this.match(this.filter(), t)
      && (!q || `${t.item.name} ${t.item.processName} ${t.item.reference}`.toLowerCase().includes(q)));
  });

  constructor() { this.load(); }

  private load() { listTasks().then((t) => this.rows.set(t)).catch((e) => this.error.set(errorText(e))); }

  /** Team tasks open read-only first, so the officer sees the application before claiming it. */
  protected open(t: TaskItem) { void this.router.navigate(['/tasks', t.id]); }

  /** Claim a team task, then open it. If the server has no claim yet, opening the task still works. */
  protected async claim(t: TaskItem, e: Event) {
    e.stopPropagation();
    this.claiming.set(t.id);
    this.error.set(null);
    try {
      await claimTask(t.id);
      await this.router.navigate(['/tasks', t.id]);
    } catch (err) {
      // 409: someone in the team took it first; 404: no longer open for this team. Either way, refresh the list.
      this.error.set(errorText(err));
      this.load();
    } finally {
      this.claiming.set(null);
    }
  }
}
