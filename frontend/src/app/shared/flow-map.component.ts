import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { roleLabel, type Flow, type Step } from '../core/api';
import { IconComponent } from './icon.component';
import { reducedMotion } from './motion';

type Kind = 'start' | 'end' | 'task' | 'auto' | 'decision';
type Node = {
  id: string; kind: Kind; name: string; role: string; roleKey: string; sla: string; num: number;
  rank: number; slot: number; x: number; y: number; w: number; h: number; color: string;
};
type Edge = { id: string; source: string; target: string; d: string; label: string; lines: string[]; lx: number; ly: number; lw: number; lh: number; back: boolean; rank: number };
type Tip = { x: number; y: number; node: Node; step: Step | undefined };

const KIND: Record<Step['type'], Kind> = { start: 'start', end: 'end', userTask: 'task', serviceTask: 'auto', decision: 'decision' };
/** One colour per role, in order of first appearance, so "who does what" reads at a glance. */
const ROLE_COLORS = ['#7a5cff', '#2f7bf6', '#f08a24', '#e5508f', '#13a89e', '#22a35a', '#8a5a2b', '#5b6478'];
const SIZE: Record<Kind, [number, number]> = { task: [256, 64], auto: [256, 64], decision: [240, 44], start: [212, 40], end: [212, 40] };
const COL = 292;      // distance between branch columns
const GAP = 46;       // vertical gap between rows (room for a branch label)

const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
const chipW = (t: string) => Math.round(t.length * 6.3 + 20);
/** Split a branch label into short lines so it fits beside the map. */
function lines(t: string, width = 14): string[] {
  const out: string[] = []; let cur = '';
  for (const w of t.split(/\s+/)) { if ((cur + ' ' + w).trim().length > width && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) out.push(cur);
  return out.slice(0, 3);
}

/** Polyline → path with rounded corners. */
function rounded(pts: [number, number][], r = 12): string {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
    const d1 = Math.min(r, Math.hypot(cx - px, cy - py) / 2), d2 = Math.min(r, Math.hypot(nx - cx, ny - cy) / 2);
    const ax = cx + Math.sign(px - cx) * d1, ay = cy + Math.sign(py - cy) * d1;
    const bx = cx + Math.sign(nx - cx) * d2, by = cy + Math.sign(ny - cy) * d2;
    d += ` L${ax} ${ay} Q${cx} ${cy} ${bx} ${by}`;
  }
  const [lx, ly] = pts[pts.length - 1];
  return d + ` L${lx} ${ly}`;
}

/**
 * The process map, drawn as a top-to-bottom journey (evidence: diagrams that fit the screen without sideways
 * scrolling are read faster; every element pairs an icon with text; each kind of step has its own shape).
 * Each role has a colour, shown in the role legend: hover a role to see only its steps.
 * Branches step out to the right and join again; "goes back" loops run down the left side in red.
 */
@Component({
  standalone: true,
  selector: 'ff-flow-map',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: flex; flex-direction: column; position: relative; }
    .top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-right: 130px; min-height: 36px; }
    .role { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px 0 8px; border-radius: 99px; border: 1px solid var(--line);
      background: var(--panel); font: 500 12px var(--f-body); color: var(--text); cursor: default; transition: border-color .2s, box-shadow .2s, opacity .2s; }
    .role i { width: 10px; height: 10px; border-radius: 4px; background: var(--c); }
    .role small { font-size: 11px; color: var(--dim); }
    .role:hover, .role:focus-visible, .role.on { border-color: var(--c); box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 16%, transparent); outline: none; }
    .top.focus .role:not(.on) { opacity: .45; }

    .scroll { overflow: auto; padding: 18px 0 12px; flex: 1; display: flex; }
    svg { display: block; margin: 0 auto; overflow: visible; flex: none; }

    .edge { fill: none; stroke: var(--edge); stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1;
      animation: ff-draw .8s var(--ease) forwards; animation-delay: calc(var(--d) * 70ms + 200ms); transition: stroke .3s, opacity .3s; }
    .edge.back { stroke: var(--bad); stroke-opacity: .75; }
    .edge.lit { stroke: #22a35a; stroke-width: 2.4; stroke-opacity: 1; }
    .dim .edge { opacity: .25; }
    .chip { opacity: 0; animation: ff-fade .5s var(--ease) forwards; animation-delay: calc(var(--d) * 70ms + 500ms); transition: opacity .3s; }
    @keyframes ff-fade { to { opacity: 1; } }
    .chip rect { fill: var(--panel); stroke: var(--line-2); }
    .chip text { fill: var(--muted); font: 600 11px var(--f-body); }
    .chip.back rect { fill: var(--bad-bg); stroke: transparent; } .chip.back text { fill: var(--bad); }
    .dim .chip { opacity: .3 !important; animation: none; }

    .node * { pointer-events: none; }
    .node .hit { pointer-events: all; fill: transparent; }
    .node { user-select: none; cursor: default; opacity: 0; transform-box: fill-box; transform-origin: center; animation: ff-node .6s var(--spring) forwards; animation-delay: calc(var(--d) * 70ms); outline: none; transition: opacity .3s; }
    @keyframes ff-node { from { opacity: 0; transform: translateY(8px) scale(.96); } to { opacity: 1; transform: none; } }
    .node.faded { opacity: .22 !important; animation: none; }
    .edit .node.task, .edit .node.auto, .edit .node.decision { cursor: pointer; }
    .pen { opacity: 0; transition: opacity .2s; }
    .pen circle { fill: var(--ink); } .pen path { stroke: var(--ink-text); }
    .edit .node:hover .pen, .edit .node:focus-visible .pen, .node.sel .pen { opacity: 1; }
    .node.sel .card, .node.sel .dec { stroke: var(--text); stroke-width: 2; }
    .card { fill: var(--node-fill); stroke: var(--node-stroke); stroke-width: 1; filter: drop-shadow(0 6px 14px rgba(17,20,30,.07)); transition: stroke .25s, filter .25s; }
    .node.auto .card { stroke-dasharray: 5 4; }
    .node:hover .card, .node:focus-visible .card { stroke: var(--c); filter: drop-shadow(0 10px 22px rgba(17,20,30,.13)); }
    .node.lit .card { stroke: #22a35a; stroke-width: 2; }
    .tile { fill: var(--c); }
    .num { fill: #fff; font: 700 13px var(--f-display); }
    .ttl { fill: var(--text); font: 600 13.5px var(--f-body); }
    .sub { fill: var(--muted); font: 500 11.5px var(--f-body); }
    .sla rect { fill: #fff3e8; stroke: #ffd2ad; } .sla text { fill: #c2600f; font: 600 11px var(--f-body); }
    :host-context(html[data-theme=dark]) .sla rect { fill: rgba(255,138,61,.16); } :host-context(html[data-theme=dark]) .sla text { fill: #ffb27a; }

    .dec { fill: #fff8e6; stroke: #f3d48a; stroke-width: 1; }
    :host-context(html[data-theme=dark]) .dec { fill: rgba(255,196,61,.1); stroke: rgba(255,196,61,.35); }
    .dia { fill: #e9a51a; }
    .q { fill: var(--text); font: 600 12.5px var(--f-body); }
    .node.decision:hover .dec, .node.decision:focus-visible .dec { stroke: #e9a51a; }
    .node.decision.lit .dec { stroke: #22a35a; stroke-width: 2; }

    .pill-s { fill: var(--ok-bg); stroke: color-mix(in srgb, #22a35a 35%, transparent); }
    .pill-e { fill: var(--ink); }
    .ps { fill: #1e8a4c; font: 600 12.5px var(--f-body); }
    :host-context(html[data-theme=dark]) .ps { fill: #5fd58d; }
    .pe { fill: var(--ink-text); font: 600 12.5px var(--f-body); }
    .node.lit .pill-s, .node.lit .pill-e { stroke: #22a35a; stroke-width: 2; }

    .token { fill: #22a35a; filter: drop-shadow(0 0 6px rgba(34,163,90,.8)); }

    .tools { position: absolute; right: 0; top: 0; display: flex; gap: 2px; padding: 3px; z-index: 3; border-radius: 12px; background: var(--panel); border: 1px solid var(--line); box-shadow: var(--shadow-s); }
    .tools button { width: 30px; height: 30px; border-radius: 9px; border: 0; background: transparent; color: var(--muted); display: grid; place-items: center; cursor: pointer; }
    .tools button:hover { background: var(--panel-3); color: var(--text); }
    .tools .pct { width: auto; min-width: 46px; font: 600 11.5px var(--f-body); }

    .tip { position: absolute; z-index: 5; width: 272px; border-radius: 16px; border: 1px solid var(--line-2); pointer-events: none; overflow: hidden;
      background: var(--panel); box-shadow: 0 22px 50px -16px rgba(17,20,30,.32); animation: ff-pop .22s var(--spring); }
    .tip .th { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--line); }
    .tip .tn { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; color: #fff; font: 700 12px var(--f-display); flex: none; background: var(--c); }
    .tip .tn.dec { background: #fff3d6; color: #c98a06; }
    .tip b { font: 600 13.5px var(--f-display); display: block; line-height: 1.3; }
    .tip .gu { display: block; font-size: 12px; color: var(--muted); margin-top: 1px; }
    .tip dl { margin: 0; padding: 10px 14px 12px; display: grid; grid-template-columns: auto 1fr; gap: 8px 14px; font-size: 12.5px; }
    .tip dt { color: var(--dim); }
    .tip dd { margin: 0; color: var(--text); font-weight: 600; text-align: right; }
    .tip dd i { display: inline-block; width: 8px; height: 8px; border-radius: 3px; background: var(--c); margin-right: 6px; }
    .tip .chips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
    .tip .chips span { font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 99px; background: var(--panel-2); border: 1px solid var(--line); }
    .tip .tf { display: flex; align-items: center; gap: 6px; padding: 9px 14px; border-top: 1px solid var(--line); background: var(--panel-2); font-size: 11.5px; color: var(--muted); }

    .legend { display: flex; align-items: center; gap: 18px; padding: 12px 2px 0; border-top: 1px solid var(--line); color: var(--dim); font-size: 12px; flex-wrap: wrap; }
    .legend span { display: inline-flex; align-items: center; gap: 7px; }
    .legend i { width: 18px; height: 2px; background: var(--edge); }
    .legend i.b { background: var(--bad); } .legend i.a { height: 10px; width: 14px; border-radius: 3px; border: 1.5px dashed var(--edge); background: none; }
    .legend i.d { width: 9px; height: 9px; background: #e9a51a; transform: rotate(45deg); border-radius: 2px; }
  `,
  template: `
    @if (graph(); as g) {
      <div class="top" [class.focus]="!!role()" role="list" aria-label="Who does the steps">
        @for (r of g.roles; track r.key) {
          <span class="role" role="listitem" tabindex="0" [class.on]="role() === r.key" [style.--c]="r.color"
            (pointerenter)="role.set(r.key)" (pointerleave)="role.set(null)" (focus)="role.set(r.key)" (blur)="role.set(null)">
            <i></i>{{ r.label }}<small>{{ r.count }}</small>
          </span>
        }
      </div>
      <div class="tools" role="group" aria-label="Map zoom">
        <button type="button" aria-label="Zoom out" (click)="zoom(0.85)"><ff-icon name="zoomOut" [size]="15" /></button>
        <button type="button" class="pct" aria-label="Reset zoom" title="Reset zoom" (click)="scale.set(1)">{{ pct() }}%</button>
        <button type="button" aria-label="Zoom in" (click)="zoom(1.18)"><ff-icon name="zoomIn" [size]="15" /></button>
      </div>

      <div class="scroll">
        @for (k of [play()]; track k) {
          <svg [attr.viewBox]="'0 0 ' + g.w + ' ' + g.h" [style.width.px]="g.w * scale()" [style.max-width]="scale() === 1 ? '100%' : 'none'"
            [class.dim]="!!role()" [class.edit]="editable()" role="img" [attr.aria-label]="'Process map with ' + g.nodes.length + ' steps. The same steps are listed in the Steps tab.'">
            <defs>
              <marker id="ff-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M1 1L9 5L1 9" fill="none" style="stroke: var(--edge)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></marker>
              <marker id="ff-arr-b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M1 1L9 5L1 9" fill="none" style="stroke: var(--bad)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></marker>
              <marker id="ff-arr-l" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M1 1L9 5L1 9" fill="none" stroke="#22a35a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></marker>
            </defs>

            @for (e of g.edges; track e.id) {
              <path class="edge" [class.back]="e.back" [class.lit]="litEdges().has(e.id)" [attr.data-edge]="e.id" pathLength="1" [attr.d]="e.d" [style.--d]="e.rank"
                [attr.marker-end]="litEdges().has(e.id) ? 'url(#ff-arr-l)' : e.back ? 'url(#ff-arr-b)' : 'url(#ff-arr)'" />
            }

            @for (n of g.nodes; track n.id) {
              <g [class]="'node ' + n.kind" [class.lit]="litNodes().has(n.id)" [class.faded]="!!role() && n.roleKey !== role()" [style.--d]="n.rank" [style.--c]="n.color"
                [attr.tabindex]="n.kind === 'start' || n.kind === 'end' ? null : 0"
                [attr.aria-label]="n.name + (n.role ? ', ' + n.role : '') + (n.sla ? ', ' + n.sla : '')"
                [class.sel]="selected() === n.id" (click)="pick(n)" (keydown.enter)="pick(n)"
                (pointerenter)="show(n, $event)" (pointerleave)="tip.set(null)" (focus)="show(n, $event)" (blur)="tip.set(null)">
                <rect class="hit" [attr.x]="n.x - 4" [attr.y]="n.y - 12" [attr.width]="n.w + 8" [attr.height]="n.h + 16" rx="16" />
                @switch (n.kind) {
                  @case ('start') {
                    <rect class="pill-s" [attr.x]="n.x" [attr.y]="n.y" [attr.width]="n.w" [attr.height]="n.h" [attr.rx]="n.h / 2" />
                    <path [attr.d]="'M' + (n.x + 20) + ' ' + (n.y + 14) + ' l9 6 l-9 6 z'" fill="#22a35a" />
                    <text class="ps" [attr.x]="n.x + n.w / 2 + 8" [attr.y]="n.y + n.h / 2 + 4.5" text-anchor="middle">{{ clip(n.name, 26) }}</text>
                  }
                  @case ('end') {
                    <rect class="pill-e" [attr.x]="n.x" [attr.y]="n.y" [attr.width]="n.w" [attr.height]="n.h" [attr.rx]="n.h / 2" />
                    <path [attr.d]="'M' + (n.x + 19) + ' ' + (n.y + 20) + ' l4 4 l8 -8'" fill="none" style="stroke: var(--ink-text)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                    <text class="pe" [attr.x]="n.x + n.w / 2 + 8" [attr.y]="n.y + n.h / 2 + 4.5" text-anchor="middle">{{ clip(n.name, 26) }}</text>
                  }
                  @case ('decision') {
                    <rect class="dec" [attr.x]="n.x" [attr.y]="n.y" [attr.width]="n.w" [attr.height]="n.h" rx="12" />
                    <rect class="dia" [attr.x]="n.x + 15" [attr.y]="n.y + n.h / 2 - 6" width="12" height="12" rx="2.5"
                      [attr.transform]="'rotate(45 ' + (n.x + 21) + ' ' + (n.y + n.h / 2) + ')'" />
                    <text class="q" [attr.x]="n.x + 40" [attr.y]="n.y + n.h / 2 + 4.5">{{ clip(n.name, 30) }}</text>
                  }
                  @default {
                    <rect class="card" [attr.x]="n.x" [attr.y]="n.y" [attr.width]="n.w" [attr.height]="n.h" rx="14" />
                    <rect class="tile" [attr.x]="n.x + 12" [attr.y]="n.y + 14" width="36" height="36" rx="10" />
                    <text class="num" [attr.x]="n.x + 30" [attr.y]="n.y + 37" text-anchor="middle">{{ n.num }}</text>
                    <text class="ttl" [attr.x]="n.x + 60" [attr.y]="n.y + 29">{{ clip(n.name, 25) }}</text>
                    <text class="sub" [attr.x]="n.x + 60" [attr.y]="n.y + 46">{{ n.kind === 'auto' ? 'Automatic' : n.role }}</text>
                    @if (n.sla) {
                      <g class="sla">
                        <rect [attr.x]="n.x + n.w - 78" [attr.y]="n.y - 11" width="66" height="22" rx="11" />
                        <circle [attr.cx]="n.x + n.w - 64" [attr.cy]="n.y" r="4.6" fill="none" stroke="#e07a1f" stroke-width="1.4" />
                        <path [attr.d]="'M' + (n.x + n.w - 64) + ' ' + (n.y - 2.5) + ' v2.8 h2'" fill="none" stroke="#e07a1f" stroke-width="1.4" stroke-linecap="round" />
                        <text [attr.x]="n.x + n.w - 54" [attr.y]="n.y + 4">{{ n.sla }}</text>
                      </g>
                    }
                  }
                }
                @if (editable() && n.kind !== 'start' && n.kind !== 'end') {
                  <g class="pen"><circle [attr.cx]="n.x + n.w - (n.kind === 'decision' ? 22 : 24)" [attr.cy]="n.y + n.h - (n.kind === 'decision' ? 22 : 18)" r="11" />
                    <path [attr.d]="pen(n)" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></g>
                }
              </g>
            }

            @for (e of g.edges; track e.id) {
              @if (e.label) {
                <g class="chip" [class.back]="e.back" [style.--d]="e.rank">
                  <rect [attr.x]="e.lx - e.lw / 2" [attr.y]="e.ly - e.lh / 2" [attr.width]="e.lw" [attr.height]="e.lh" [attr.rx]="e.lines.length > 1 ? 10 : 11" />
                  @for (l of e.lines; track $index) {
                    <text [attr.x]="e.lx" [attr.y]="e.ly + 4 + ($index - (e.lines.length - 1) / 2) * 14" text-anchor="middle">{{ l }}</text>
                  }
                </g>
              }
            }
            <circle class="token" r="6" [attr.cx]="token().x" [attr.cy]="token().y" [style.opacity]="token().on ? 1 : 0" />
          </svg>
        }
      </div>
      <div class="legend"><span><i></i>Next step</span><span><i class="b"></i>Goes back</span><span><i class="d"></i>Decision</span><span><i class="a"></i>Automatic step</span><ng-content /></div>
    } @else {
      <p class="muted small" style="padding:24px">This map could not be drawn.</p>
    }
    @if (tip(); as t) {
      <div class="tip" [style.left.px]="t.x" [style.top.px]="t.y" [style.--c]="t.node.color" role="tooltip">
        <div class="th">
          @if (t.node.kind === 'decision') { <span class="tn dec">?</span> } @else { <span class="tn">{{ t.node.num }}</span> }
          <div style="min-width:0"><b>{{ t.node.name }}</b>@if (t.step?.name_gu) { <span class="gu" lang="gu">{{ t.step?.name_gu }}</span> }</div>
        </div>
        <dl>
          <dt>Who</dt><dd>@if (t.node.kind === 'task') { <i></i> }{{ t.node.kind === 'decision' ? 'Automatic rule' : t.node.kind === 'auto' ? 'Automatic' : t.node.role || '-' }}</dd>
          @if (t.node.sla) { <dt>Time limit</dt><dd>{{ t.node.sla }}</dd> }
          @if (t.node.kind === 'decision') { <dt>Branches</dt><dd>{{ branchCount(t.node.id) }}</dd> }
          @if (t.step?.form?.length) {
            <dt>Form</dt><dd><span class="chips">@for (f of t.step?.form ?? []; track f.key) { <span>{{ f.label_en }}</span> }</span></dd>
          }
        </dl>
        @if (editable()) { <div class="tf"><ff-icon name="edit" [size]="12" />Click to edit</div> }
      </div>
    }
  `,
})
export class FlowMapComponent {
  readonly steps = input<Step[]>([]);
  readonly flows = input<Flow[]>([]);
  /** Owners can click a step to edit it. */
  readonly editable = input(false);
  readonly selected = input<string | null>(null);
  readonly select = output<{ id: string; color: string; num: number }>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly scale = signal(1);
  protected readonly pct = computed(() => Math.round(this.scale() * 100));
  protected readonly role = signal<string | null>(null);
  protected readonly play = signal(0);
  protected readonly tip = signal<Tip | null>(null);
  protected readonly litNodes = signal(new Set<string>());
  protected readonly litEdges = signal(new Set<string>());
  protected readonly token = signal({ x: 0, y: 0, on: false });
  protected readonly clip = clip;

  protected readonly graph = computed(() => {
    try { return this.layout(this.steps(), this.flows()); } catch { return null; }
  });

  constructor() { inject(DestroyRef).onDestroy(() => this.tip.set(null)); }

  private layout(steps: Step[], flows: Flow[]) {
    if (!steps.length) return null;
    const byId = new Map(steps.map((s) => [s.id, s]));
    const fl = flows.filter((f) => byId.has(f.source) && byId.has(f.target));
    const outs = new Map<string, Flow[]>();
    fl.forEach((f) => outs.set(f.source, [...(outs.get(f.source) ?? []), f]));

    // 1. Back edges: a flow to a step still on the walk's stack goes backwards.
    const start = steps.find((s) => s.type === 'start') ?? steps[0];
    const back = new Set<Flow>(), state = new Map<string, number>();
    const walk = (id: string) => {
      state.set(id, 1);
      for (const f of outs.get(id) ?? []) {
        const st = state.get(f.target);
        if (st === 1) back.add(f); else if (!st) walk(f.target);
      }
      state.set(id, 2);
    };
    walk(start.id);
    steps.forEach((s) => { if (!state.has(s.id)) walk(s.id); });
    const fwd = fl.filter((f) => !back.has(f));

    // 2. Rows: longest path from the start over forward flows.
    const rank = new Map<string, number>(steps.map((s) => [s.id, 0]));
    for (let i = 0; i < steps.length; i++) {
      let moved = false;
      for (const f of fwd) { const r = rank.get(f.source)! + 1; if (r > rank.get(f.target)!) { rank.set(f.target, r); moved = true; } }
      if (!moved) break;
    }

    // 3. Columns: a decision keeps its furthest-reaching branch in line; other branches step out to the right.
    const order = [...steps].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    const slot = new Map<string, number>(), prefer = new Map<string, number[]>();
    const taken = new Set<string>();
    for (const s of order) {
      const preds = fwd.filter((f) => f.target === s.id);
      const cands = preds.flatMap((f) => byId.get(f.source)!.type === 'decision' ? (prefer.get(s.id) ?? []) : [slot.get(f.source) ?? 0]);
      let sl = cands.length ? Math.min(...cands) : 0;
      while (taken.has(`${rank.get(s.id)}:${sl}`)) sl++;
      slot.set(s.id, sl); taken.add(`${rank.get(s.id)}:${sl}`);
      if (s.type === 'decision') {
        const ts = fwd.filter((f) => f.source === s.id).sort((a, b) => rank.get(b.target)! - rank.get(a.target)!);
        ts.forEach((f, i) => prefer.set(f.target, [...(prefer.get(f.target) ?? []), sl + i]));
      }
    }

    // 4. Roles and colours.
    const roleKeys: string[] = [];
    steps.forEach((s) => { if (s.role && s.type === 'userTask' && !roleKeys.includes(s.role)) roleKeys.push(s.role); });
    const color = (r: string | null, t: Step['type']) => t === 'serviceTask' || !r ? '#5b6478' : ROLE_COLORS[roleKeys.indexOf(r) % ROLE_COLORS.length];

    // 5. Geometry.
    const backs = fl.filter((f) => back.has(f));
    const backLabelW = Math.max(0, ...backs.map((f) => Math.max(0, ...lines(f.label ?? '').map(chipW))));
    const padL = Math.max(36, 30 + backs.length * 14 + (backLabelW ? backLabelW + 8 : 0));
    const rows = Math.max(...rank.values()) + 1;
    const rowH = Array.from({ length: rows }, (_, r) => Math.max(0, ...order.filter((s) => rank.get(s.id) === r).map((s) => SIZE[KIND[s.type]][1])));
    const rowY: number[] = [];
    let yy = 8;
    rowH.forEach((h, r) => { rowY[r] = yy; yy += h + GAP; });
    const nodes: Node[] = order.map((s) => {
      const kind = KIND[s.type], [w, h] = SIZE[kind], r = rank.get(s.id)!, sl = slot.get(s.id)!;
      const cx = padL + SIZE.task[0] / 2 + sl * COL;
      return {
        id: s.id, kind, name: s.name_en, role: s.role ? roleLabel(s.role) : '', roleKey: s.type === 'serviceTask' ? '__auto' : s.role ?? '',
        sla: s.sla_days ? `${s.sla_days} day${s.sla_days > 1 ? 's' : ''}` : '', num: 0,
        rank: r, slot: sl, x: cx - w / 2, y: rowY[r] + (rowH[r] - h) / 2, w, h, color: color(s.role, s.type),
      };
    });
    // Number the working steps in reading order (top to bottom, then left to right).
    let num = 0;
    [...nodes].sort((a, b) => a.rank - b.rank || a.slot - b.slot).forEach((n) => { if (n.kind === 'task' || n.kind === 'auto') n.num = ++num; });
    const pos = new Map(nodes.map((n) => [n.id, n]));
    const occupied = (sl: number, r0: number, r1: number) => nodes.some((n) => n.slot === sl && n.rank > r0 && n.rank < r1);
    const maxRight = Math.max(...nodes.map((n) => n.x + n.w));

    const edges: Edge[] = [];
    let gl = 0, gr = 0;
    fl.forEach((f, i) => {
      const s = pos.get(f.source)!, t = pos.get(f.target)!;
      const scx = s.x + s.w / 2, tcx = t.x + t.w / 2, scy = s.y + s.h / 2, tcy = t.y + t.h / 2;
      const label = clip(f.label ?? '', 40), ls = label ? (back.has(f) ? lines(label) : [label]) : [];
      const lw = Math.max(0, ...ls.map(chipW)), lh = 22 + (ls.length - 1) * 14;
      let pts: [number, number][], lx: number, ly: number;
      if (back.has(f)) {
        const gx = padL - 22 - gl++ * 14;
        pts = [[s.x, scy], [gx, scy], [gx, tcy], [t.x, tcy]];
        lx = gx - 8 - lw / 2; ly = (scy + tcy) / 2;
      } else if (t.slot === s.slot && !occupied(s.slot, s.rank, t.rank)) {
        pts = [[scx, s.y + s.h], [tcx, t.y]];
        lx = scx; ly = s.y + s.h + GAP / 2 - 2;
      } else if (t.slot > s.slot) {
        pts = [[s.x + s.w, scy], [tcx, scy], [tcx, t.y]];
        lx = (s.x + s.w + tcx) / 2; ly = scy;
      } else if (t.slot < s.slot) {
        const my = t.y - GAP / 2 + 6;
        pts = [[scx, s.y + s.h], [scx, my], [tcx + 14, my], [tcx + 14, t.y]];
        lx = (scx + tcx) / 2; ly = my;
      } else {
        const gx = maxRight + 24 + gr++ * 14;
        pts = [[s.x + s.w, scy], [gx, scy], [gx, tcy], [t.x + t.w, tcy]];
        lx = gx + 8 + lw / 2; ly = (scy + tcy) / 2;
      }
      edges.push({ id: `${f.source}>${f.target}#${i}`, source: f.source, target: f.target, d: rounded(pts), label, lines: ls, lx, ly, lw, lh, back: back.has(f), rank: s.rank });
    });

    const labelRight = Math.max(0, ...edges.filter((e) => e.label).map((e) => e.lx + e.lw / 2));
    const w = Math.ceil(Math.max(maxRight + 24 + gr * 14, labelRight) + 16);
    const roles = roleKeys.map((k) => ({ key: k, label: roleLabel(k), color: color(k, 'userTask'), count: nodes.filter((n) => n.roleKey === k).length }));
    if (nodes.some((n) => n.kind === 'auto')) roles.push({ key: '__auto', label: 'Automatic', color: '#5b6478', count: nodes.filter((n) => n.kind === 'auto').length });
    return { nodes, edges, roles, w, h: Math.ceil(yy - GAP + 12) };
  }

  protected zoom(f: number) { this.scale.set(Math.min(2, Math.max(0.5, +(this.scale() * f).toFixed(2)))); }
  protected branchCount(id: string) { return this.flows().filter((f) => f.source === id).length; }
  protected pick(n: Node) {
    if (!this.editable() || n.kind === 'start' || n.kind === 'end') return;
    this.tip.set(null);
    this.select.emit({ id: n.id, color: n.color, num: n.num });
  }
  /** Small pencil glyph centred in the edit badge. */
  protected pen(n: Node) {
    const cx = n.x + n.w - (n.kind === 'decision' ? 22 : 24), cy = n.y + n.h - (n.kind === 'decision' ? 22 : 18);
    return `M${cx - 4} ${cy + 4} l1 -3 l5 -5 l2 2 l-5 5 z`;
  }

  protected show(n: Node, e: Event) {
    if (n.kind === 'start' || n.kind === 'end') return;
    const t = (e.currentTarget as Element).getBoundingClientRect(), h = this.host.getBoundingClientRect();
    const W = 284, right = t.right - h.left + 12, left = t.left - h.left - W - 12;
    // Beside the step when there is room, so the next steps stay visible; otherwise below it.
    const [x, y] = right + W <= h.width ? [right, t.top - h.top] : left >= 0 ? [left, t.top - h.top]
      : [Math.max(8, Math.min(t.left - h.left + t.width / 2 - W / 2, h.width - W)), t.bottom - h.top + 8];
    this.tip.set({ x, y, node: n, step: this.steps().find((s) => s.id === n.id) });
  }

  /** Draw the map in again (after a change or "Replay"). */
  replay() {
    this.litNodes.set(new Set());
    this.litEdges.set(new Set());
    this.play.update((p) => p + 1);
  }

  /** Light up a test route step by step, with a token running along each arrow. */
  async runToken(route: string[]): Promise<void> {
    const g = this.graph();
    if (!g || !route.length) return;
    const lit = new Set<string>(), litE = new Set<string>();
    this.litNodes.set(new Set()); this.litEdges.set(new Set());
    const start = g.nodes.find((n) => n.kind === 'start');
    const kind = new Map(g.nodes.map((n) => [n.id, n.kind]));
    // Test results may list only people steps: find the way through decisions and automatic steps in between.
    const between = (a: string, b: string): string[] => {
      const prev = new Map<string, string>([[a, '']]);
      const queue = [a];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const e of g.edges.filter((x) => x.source === cur)) {
          if (prev.has(e.target)) continue;
          prev.set(e.target, cur);
          if (e.target === b) {
            const path: string[] = [];
            for (let n = prev.get(b)!; n && n !== a; n = prev.get(n)!) path.unshift(n);
            return path;
          }
          if (kind.get(e.target) === 'decision' || kind.get(e.target) === 'auto') queue.push(e.target);
        }
      }
      return [];
    };
    const named = [...(start && route[0] !== start.id ? [start.id] : []), ...route];
    const ids: string[] = [];
    named.forEach((id, i) => { if (i > 0) ids.push(...between(named[i - 1], id)); ids.push(id); });
    const last = ids[ids.length - 1];
    const toEnd = g.edges.find((e) => e.source === last && kind.get(e.target) === 'end');
    if (toEnd) ids.push(toEnd.target);
    const rm = reducedMotion();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, rm ? 0 : ms));
    for (let i = 0; i < ids.length; i++) {
      lit.add(ids[i]); this.litNodes.set(new Set(lit));
      await wait(200);
      const e = g.edges.find((x) => x.source === ids[i] && x.target === ids[i + 1]);
      if (!e) continue;
      litE.add(e.id); this.litEdges.set(new Set(litE));
      const path = this.host.querySelector<SVGPathElement>(`path[data-edge="${CSS.escape(e.id)}"]`);
      if (!path || rm) continue;
      await new Promise<void>((done) => {
        const L = path.getTotalLength(), t0 = performance.now(), dur = 380;
        const step = (t: number) => {
          const p = Math.min(1, (t - t0) / dur), pt = path.getPointAtLength(L * p);
          this.token.set({ x: pt.x, y: pt.y, on: true });
          if (p < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
    }
    this.token.update((t) => ({ ...t, on: false }));
  }
}
