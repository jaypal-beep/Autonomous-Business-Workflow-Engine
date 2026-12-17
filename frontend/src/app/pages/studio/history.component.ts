import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { fmtDateTime, getVersion, getVersions, restoreVersion, roleLabel, type VersionRow, type VersionView } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { IconComponent } from '../../shared/icon.component';
import { errorText } from '../../shared/loading.component';
import { StatusTagComponent } from '../../shared/tags.component';

const CAUSE: Record<string, { label: string; icon: string; c: string }> = {
  GENERATE: { label: 'Forged by AI', icon: 'ai', c: '#7a5cff' }, CHAT: { label: 'Changed by chat', icon: 'chat', c: '#2f7bf6' },
  UNDO: { label: 'Restored', icon: 'undo', c: '#13a89e' }, MANUAL: { label: 'Edited by hand', icon: 'edit', c: '#f08a24' },
  FIX: { label: 'Fixed', icon: 'check', c: '#22a35a' },
};
type Change = { kind: 'add' | 'del' | 'mod'; text: string };
type Model = VersionView['model'];

/** Every change made between two versions, in plain words (SRS S-05 "compare visually and textually"). */
function diff(a: Model, b: Model): Change[] {
  const out: Change[] = [];
  const A = new Map(a.steps.map((s) => [s.id, s])), B = new Map(b.steps.map((s) => [s.id, s]));
  for (const s of b.steps) if (!A.has(s.id)) out.push({ kind: 'add', text: `Added step "${s.name_en}"${s.role ? ' for ' + roleLabel(s.role) : ''}` });
  for (const s of a.steps) if (!B.has(s.id)) out.push({ kind: 'del', text: `Removed step "${s.name_en}"` });
  for (const s of b.steps) {
    const o = A.get(s.id);
    if (!o) continue;
    if (o.name_en !== s.name_en) out.push({ kind: 'mod', text: `Renamed "${o.name_en}" to "${s.name_en}"` });
    if ((o.name_gu ?? '') !== (s.name_gu ?? '')) out.push({ kind: 'mod', text: `Changed the Gujarati name of "${s.name_en}"` });
    if (o.role !== s.role) out.push({ kind: 'mod', text: `"${s.name_en}" now done by ${s.role ? roleLabel(s.role) : 'no one'} (was ${o.role ? roleLabel(o.role) : 'no one'})` });
    if ((o.sla_days ?? null) !== (s.sla_days ?? null)) out.push({ kind: 'mod', text: `"${s.name_en}" time limit ${o.sla_days ?? '-'} → ${s.sla_days ?? '-'} days` });
    const of = (o.form ?? []).map((f) => f.key).join(), nf = (s.form ?? []).map((f) => f.key).join();
    if (of !== nf) out.push({ kind: 'mod', text: `"${s.name_en}" form ${(o.form ?? []).length} → ${(s.form ?? []).length} fields` });
  }
  const key = (f: Model['flows'][number]) => `${f.source}>${f.target}`;
  const FA = new Map(a.flows.map((f) => [key(f), f])), FB = new Map(b.flows.map((f) => [key(f), f]));
  const name = (m: Model, id: string) => m.steps.find((s) => s.id === id)?.name_en ?? id;
  for (const [k, f] of FB) {
    const o = FA.get(k);
    if (!o) { if (A.has(f.source) && A.has(f.target)) out.push({ kind: 'add', text: `New route "${name(b, f.source)}" → "${name(b, f.target)}"` }); }
    else if ((o.condition ?? '') !== (f.condition ?? '') || (o.label ?? '') !== (f.label ?? '')) out.push({ kind: 'mod', text: `Rule changed on "${name(b, f.source)}" → "${name(b, f.target)}"` });
  }
  for (const [k, f] of FA) if (!FB.has(k) && B.has(f.source) && B.has(f.target)) out.push({ kind: 'del', text: `Removed route "${name(a, f.source)}" → "${name(a, f.target)}"` });
  return out;
}

/** Every version is kept. Restoring copies an old version into a new one, so nothing is ever lost. */
@Component({
  standalone: true,
  selector: 'ff-history',
  imports: [AlertComponent, IconComponent, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .bar { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; font-size: 13px; color: var(--muted); flex-wrap: wrap; }
    .bar b { color: var(--text); }
    ol { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 18px; background: var(--panel); overflow: hidden; }
    li { display: flex; align-items: center; gap: 14px; padding: 12px 14px; flex-wrap: wrap; transition: background-color .2s; }
    li + li { border-top: 1px solid var(--line); }
    li:hover, li.pick { background: var(--panel-2); }
    .ck { width: 20px; height: 20px; accent-color: var(--ink); cursor: pointer; flex: none; }
    .ic { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; flex: none; color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
    .t b { font-weight: 600; }
    .t .tag { margin-left: 6px; font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 99px; background: var(--ink); color: var(--ink-text); }
    .t .tag.live { background: var(--ok-bg); color: var(--ok); }
    .t small { display: block; font-size: 12.5px; color: var(--muted); }
    .grow { flex: 1; min-width: 160px; }
    .cmp { margin-bottom: 14px; border: 1px solid var(--line-2); border-radius: 18px; background: var(--panel); overflow: hidden; }
    .cmp-h { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--line); background: var(--panel-2); }
    .cmp-h b { font: 600 15px var(--f-display); }
    .vchip { font: 700 12px var(--f-display); padding: 3px 9px; border-radius: 8px; background: var(--panel); border: 1px solid var(--line-2); }
    .cmp ul { list-style: none; margin: 0; padding: 8px; }
    .cmp li { border: 0; padding: 8px 10px; gap: 10px; font-size: 13.5px; flex-wrap: nowrap; }
    .mk { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; flex: none; font: 700 13px var(--f-display); }
    .mk.add { background: var(--ok-bg); color: var(--ok); }
    .mk.del { background: var(--bad-bg); color: var(--bad); }
    .mk.mod { background: #fff3e8; color: #c2600f; }
    :host-context(html[data-theme=dark]) .mk.mod { background: rgba(240,138,36,.16); color: #ffb26b; }
    .same { padding: 18px; text-align: center; color: var(--muted); font-size: 13.5px; }
    .x { margin-left: auto; }
  `,
  template: `
    @if (error()) { <div style="margin-bottom:12px"><ff-alert kind="error" title="That didn't work">{{ error() }}</ff-alert></div> }

    @if (compare(); as c) {
      <section class="cmp" aria-live="polite">
        <div class="cmp-h">
          <ff-icon name="history" [size]="16" /><b>Changes</b><span class="vchip">v{{ c.from }}</span><ff-icon name="arrow" [size]="14" /><span class="vchip">v{{ c.to }}</span>
          <button type="button" class="btn btn-ghost btn-sm x" (click)="picked.set([])"><ff-icon name="close" [size]="14" />Close</button>
        </div>
        @if (c.changes; as list) {
          @if (list.length) {
            <ul>@for (ch of list; track $index) { <li><span class="mk" [class]="'mk ' + ch.kind">{{ ch.kind === 'add' ? '+' : ch.kind === 'del' ? '−' : '~' }}</span>{{ ch.text }}</li> }</ul>
          } @else { <div class="same">No differences in steps, roles, time limits, forms or rules.</div> }
        } @else { <div class="skeleton" style="height:90px;margin:12px" role="status" aria-label="Comparing"></div> }
      </section>
    }

    @if (rows(); as rows) {
      @if (rows.length > 1 && !compare()) { <div class="bar"><ff-icon name="info" [size]="14" />Tick <b>two versions</b> to compare them</div> }
      <ol aria-label="Versions, newest first">
        @for (r of rows; track r.number) {
          <li [class.pick]="picked().includes(r.number)">
            @if (rows.length > 1) {
              <input type="checkbox" class="ck" [checked]="picked().includes(r.number)" [attr.aria-label]="'Compare version ' + r.number" (change)="pick(r.number)" />
            }
            <span class="ic" [style.--c]="cause(r.cause).c"><ff-icon [name]="cause(r.cause).icon" [size]="16" /></span>
            <div class="grow t">
              <b>Version {{ r.number }}</b>
              @if (r.number === v().version) { <span class="tag">Current</span> }
              @if (r.number === v().liveVersion) { <span class="tag live">Live</span> }
              <small>{{ cause(r.cause).label }} · {{ r.author }} · {{ when(r.createdAt) }}</small>
            </div>
            <ff-status-tag [status]="r.status" />
            @if (canRestore() && r.number !== v().version) {
              <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy() !== null" (click)="restore(r.number)">
                <ff-icon name="undo" [size]="15" />{{ busy() === r.number ? 'Restoring…' : 'Restore' }}<span class="sr-only"> version {{ r.number }}</span>
              </button>
            }
          </li>
        }
      </ol>
    } @else if (!error()) {
      <div class="skeleton" style="height:160px" role="status" aria-label="Loading versions"></div>
    }
  `,
})
export class HistoryComponent {
  readonly v = input.required<VersionView>();
  readonly canRestore = input(false);
  readonly restored = output<VersionView>();
  protected readonly rows = signal<VersionRow[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<number | null>(null);
  protected readonly picked = signal<number[]>([]);
  private readonly changes = signal<{ key: string; list: Change[] } | null>(null);
  protected readonly when = fmtDateTime;
  protected cause(c: string) { return CAUSE[c] ?? { label: c, icon: 'edit', c: '#5b6478' }; }

  protected readonly compare = computed(() => {
    const p = this.picked();
    if (p.length !== 2) return null;
    const [from, to] = [Math.min(...p), Math.max(...p)];
    const ch = this.changes();
    return { from, to, changes: ch && ch.key === `${from}-${to}` ? ch.list : null };
  });

  constructor() {
    effect(() => {
      const v = this.v();
      this.picked.set([]);
      getVersions(v.processKey).then((r) => this.rows.set(r)).catch((e) => this.error.set(errorText(e)));
    }, { allowSignalWrites: true });
  }

  protected async pick(n: number) {
    const p = this.picked();
    const next = p.includes(n) ? p.filter((x) => x !== n) : [...p, n].slice(-2);
    this.picked.set(next);
    if (next.length !== 2) return;
    const [from, to] = [Math.min(...next), Math.max(...next)];
    const key = this.v().processKey;
    try {
      const [a, b] = await Promise.all([getVersion(key, from), getVersion(key, to)]);
      this.changes.set({ key: `${from}-${to}`, list: diff(a.model, b.model) });
    } catch (e) {
      this.error.set(errorText(e));
      this.picked.set([]);
    }
  }

  protected async restore(n: number) {
    this.busy.set(n);
    this.error.set(null);
    try { this.restored.emit(await restoreVersion(this.v().processKey, n)); } catch (e) { this.error.set(errorText(e)); } finally { this.busy.set(null); }
  }
}
