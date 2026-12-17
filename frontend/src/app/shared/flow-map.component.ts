import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import { roleLabel, type Step } from '../core/api';
import { IconComponent } from './icon.component';
import { reducedMotion } from './motion';

type Kind = 'start' | 'end' | 'task' | 'auto' | 'decision';
type Node = { id: string; kind: Kind; x: number; y: number; w: number; h: number; name: string; lines: string[]; role: string; sla: string; rank: number };
type Edge = { id: string; source: string; target: string; d: string; label: string; lx: number; ly: number; back: boolean; rank: number };
type Tip = { x: number; y: number; node: Node; step: Step | undefined };

const KIND: Record<string, Kind> = { startEvent: 'start', endEvent: 'end', userTask: 'task', serviceTask: 'auto', scriptTask: 'auto', task: 'task', exclusiveGateway: 'decision' };

/** Split a label into at most `max` lines of about `width` characters. */
function wrap(text: string, width: number, max = 2): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > max) { lines.length = max; lines[max - 1] = lines[max - 1].replace(/.{0,2}$/, '') + '…'; }
  return lines;
}

/**
 * The process map. Drawn from the BPMN layout the backend generates (shapes + waypoints), styled to the theme,
 * with a draw-in animation and a test-run token. Steps are focusable; hover or focus shows details.
 */
@Component({
  standalone: true,
  selector: 'ff-flow-map',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; position: relative; }
    .scroll { overflow: auto; padding: 8px 4px; }
    svg { display: block; overflow: visible; margin: 0 auto; }
    .edge { fill: none; stroke: var(--edge); stroke-width: 2; stroke-linejoin: round; stroke-dasharray: 1; stroke-dashoffset: 1;
      animation: ff-draw .9s var(--ease) forwards; animation-delay: calc(var(--d) * 90ms + 150ms); transition: stroke .3s; }
    .edge.back { stroke: var(--bad); stroke-opacity: .7; stroke-width: 1.6; }
    .edge.lit { stroke: var(--saffron); stroke-opacity: 1; filter: drop-shadow(0 0 6px var(--saffron)); }
    .node { opacity: 0; transform-box: fill-box; transform-origin: center; animation: ff-node .7s var(--spring) forwards; animation-delay: calc(var(--d) * 90ms); cursor: default; outline: none; }
    @keyframes ff-node { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: none; } }
    .shape { fill: var(--node-fill); stroke: var(--node-stroke); stroke-width: 1.4; transition: fill .35s, stroke .35s, filter .35s; }
    .node:hover .shape, .node:focus-visible .shape { stroke: var(--saffron-2); filter: drop-shadow(0 0 14px rgba(255,154,60,.55)); }
    .node.lit .shape { stroke: var(--ok); filter: drop-shadow(0 0 16px rgba(52,224,161,.6)); }
    :host-context(html[data-theme=dark]) .node.lit .shape { fill: rgba(10,60,48,.92); }
    :host-context(html[data-theme=light]) .node.lit .shape { fill: #e5faf2; }
    .node.auto .shape { stroke-dasharray: 5 4; }
    .end .shape { stroke-width: 3.5; }
    .start .shape { stroke: var(--ok); }
    text { fill: var(--text); font: 600 13px var(--f-body); pointer-events: none; }
    text.role { fill: var(--muted); font: 500 11px var(--f-body); }
    text.sla { fill: var(--saffron-2); font: 700 10.5px var(--f-body); }
    text.lbl { fill: var(--violet-2); font: 600 11px var(--f-body); paint-order: stroke; stroke: var(--bg); stroke-width: 5px; stroke-linejoin: round; }
    text.lbl.back { fill: var(--bad); }
    text.q { font: 600 11.5px var(--f-body); fill: var(--muted); paint-order: stroke; stroke: var(--bg); stroke-width: 5px; }
    .token { fill: #fff; filter: drop-shadow(0 0 8px #ff9a3c) drop-shadow(0 0 16px #ff9a3c); }
    :host-context(html[data-theme=light]) .token { fill: var(--saffron); }
    .tools { position: absolute; right: 10px; top: 10px; display: flex; gap: 6px; z-index: 3; }
    .tools .icon-btn { width: 34px; height: 34px; border-radius: 10px; backdrop-filter: blur(8px); }
    .tip { position: absolute; z-index: 5; width: 240px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line-2); pointer-events: none;
      background: var(--panel-solid); box-shadow: 0 20px 40px -12px rgba(0,0,0,.55); animation: ff-pop .3s var(--spring); }
    .tip b { font: 700 13.5px var(--f-display); display: block; }
    .tip .r { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; margin-top: 6px; color: var(--muted); }
    .tip .r span:last-child { color: var(--text); font-weight: 600; text-align: right; }
    .legend { display: flex; gap: 18px; padding: 6px 4px 0; color: var(--dim); font-size: 12px; flex-wrap: wrap; }
    .legend span { display: inline-flex; align-items: center; gap: 7px; }
    .legend i { width: 18px; height: 2px; background: var(--edge); }
    .legend i.b { background: var(--bad); } .legend i.a { background: repeating-linear-gradient(90deg, var(--edge) 0 5px, transparent 5px 9px); }
  `,
  template: `
    <div class="tools" role="group" aria-label="Map zoom">
      <button type="button" class="icon-btn" aria-label="Zoom out" (click)="zoom(0.8)"><ff-icon name="zoomOut" [size]="16" /></button>
      <button type="button" class="icon-btn" aria-label="Fit to width" (click)="scale.set(1)"><ff-icon name="fit" [size]="16" /></button>
      <button type="button" class="icon-btn" aria-label="Zoom in" (click)="zoom(1.25)"><ff-icon name="zoomIn" [size]="16" /></button>
    </div>
    @if (graph(); as g) {
      <div class="scroll">
        @for (k of [play()]; track k) {
          <svg [attr.viewBox]="g.vb" [style.width]="width(g.w)" [style.min-width.px]="g.w * 0.62 * scale()" role="img"
            [attr.aria-label]="'Process map with ' + g.nodes.length + ' steps. The same steps are listed in the Steps tab.'">
            <defs>
              <marker id="ff-arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" style="fill: var(--edge)" /></marker>
              <marker id="ff-arr-b" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" style="fill: var(--bad)" /></marker>
            </defs>
            @for (e of g.edges; track e.id) {
              <path class="edge" [class.back]="e.back" [class.lit]="litEdges().has(e.id)" [attr.data-edge]="e.id" pathLength="1" [attr.d]="e.d"
                [style.--d]="e.rank" [attr.marker-end]="e.back ? 'url(#ff-arr-b)' : 'url(#ff-arr)'" />
            }
            @for (e of g.edges; track e.id) {
              @if (e.label) { <text class="lbl" [class.back]="e.back" [attr.x]="e.lx" [attr.y]="e.ly" text-anchor="middle">{{ e.label }}</text> }
            }
            @for (n of g.nodes; track n.id) {
              <g [class]="'node ' + n.kind" [class.lit]="litNodes().has(n.id)" [style.--d]="n.rank"
                [attr.tabindex]="n.kind === 'task' || n.kind === 'auto' || n.kind === 'decision' ? 0 : null"
                [attr.aria-label]="n.name + (n.role ? ', ' + n.role : '') + (n.sla ? ', ' + n.sla : '')"
                (pointerenter)="show(n, $event)" (pointerleave)="tip.set(null)" (focus)="show(n, $event)" (blur)="tip.set(null)">
                @switch (n.kind) {
                  @case ('decision') {
                    <polygon class="shape" [attr.points]="diamond(n)" />
                    <text [attr.x]="n.x + n.w / 2" [attr.y]="n.y + n.h / 2 + 4" text-anchor="middle" style="font-size:15px">?</text>
                    @for (l of n.lines; track $index) {
                      <text class="q" [attr.x]="n.x + n.w / 2" [attr.y]="n.y - 10 - (n.lines.length - 1 - $index) * 14" text-anchor="middle">{{ l }}</text>
                    }
                  }
                  @case ('start') {
                    <circle class="shape" [attr.cx]="n.x + n.w / 2" [attr.cy]="n.y + n.h / 2" [attr.r]="n.w / 2" />
                    <text class="role" [attr.x]="n.x + n.w / 2" [attr.y]="n.y + n.h + 18" text-anchor="middle">Start</text>
                  }
                  @case ('end') {
                    <circle class="shape" [attr.cx]="n.x + n.w / 2" [attr.cy]="n.y + n.h / 2" [attr.r]="n.w / 2" />
                    @for (l of n.lines; track $index) {
                      <text class="role" [attr.x]="n.x + n.w / 2" [attr.y]="n.y + n.h + 18 + $index * 14" text-anchor="middle">{{ l }}</text>
                    }
                  }
                  @default {
                    <rect class="shape" [attr.x]="n.x" [attr.y]="n.y" [attr.width]="n.w" [attr.height]="n.h" rx="16" />
                    @for (l of n.lines; track $index) {
                      <text [attr.x]="n.x + n.w / 2" [attr.y]="n.y + n.h / 2 - (n.lines.length === 2 ? 13 : 4) + $index * 16" text-anchor="middle">{{ l }}</text>
                    }
                    <text class="role" [attr.x]="n.x + n.w / 2" [attr.y]="n.y + n.h / 2 + (n.lines.length === 2 ? 23 : 16)" text-anchor="middle">
                      {{ n.kind === 'auto' ? 'Automatic' : n.role }}@if (n.sla) { <tspan class="sla"> · {{ n.sla }}</tspan> }
                    </text>
                  }
                }
              </g>
            }
            <circle class="token" r="7" [attr.cx]="token().x" [attr.cy]="token().y" [style.opacity]="token().on ? 1 : 0" />
          </svg>
        }
      </div>
      <div class="legend"><span><i></i>Flow</span><span><i class="b"></i>Goes back</span><span><i class="a"></i>Automatic step</span><span>Hover or tab to a step for details</span></div>
    } @else {
      <p class="muted small" style="padding:24px">This map could not be drawn.</p>
    }
    @if (tip(); as t) {
      <div class="tip" [style.left.px]="t.x" [style.top.px]="t.y" role="tooltip">
        <b>{{ t.node.name }}</b>
        @if (t.step?.name_gu) { <span class="small gu" style="color:var(--saffron-2)">{{ t.step?.name_gu }}</span> }
        <div class="r"><span>Who</span><span>{{ t.node.kind === 'decision' ? 'Automatic rule' : t.node.role || '-' }}</span></div>
        @if (t.node.sla) { <div class="r"><span>Time limit</span><span>{{ t.node.sla }}</span></div> }
        @if (t.step?.form?.length) { <div class="r"><span>Collects</span><span>{{ fields(t.step) }}</span></div> }
      </div>
    }
  `,
})
export class FlowMapComponent {
  readonly xml = input.required<string>();
  readonly steps = input<Step[]>([]);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly scale = signal(1);
  protected readonly play = signal(0);
  protected readonly tip = signal<Tip | null>(null);
  protected readonly litNodes = signal(new Set<string>());
  protected readonly litEdges = signal(new Set<string>());
  protected readonly token = signal({ x: 0, y: 0, on: false });

  protected readonly graph = computed(() => {
    try { return this.parse(this.xml(), this.steps()); } catch { return null; }
  });

  private parse(xml: string, steps: Step[]) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
    const byStep = new Map(steps.map((s) => [s.id, s]));
    const all = Array.from(doc.getElementsByTagNameNS('*', '*'));
    const kinds = new Map<string, { kind: Kind; name: string }>();
    const flows = new Map<string, { source: string; target: string; name: string }>();
    for (const el of all) {
      const id = el.getAttribute('id');
      if (!id) continue;
      if (KIND[el.localName]) kinds.set(id, { kind: KIND[el.localName], name: el.getAttribute('name') ?? id });
      if (el.localName === 'sequenceFlow') flows.set(id, { source: el.getAttribute('sourceRef') ?? '', target: el.getAttribute('targetRef') ?? '', name: el.getAttribute('name') ?? '' });
    }
    const nodes: Node[] = [];
    for (const sh of Array.from(doc.getElementsByTagNameNS('*', 'BPMNShape'))) {
      const id = sh.getAttribute('bpmnElement') ?? '';
      const k = kinds.get(id);
      const b = sh.getElementsByTagNameNS('*', 'Bounds')[0];
      if (!k || !b) continue;
      const step = byStep.get(id);
      const name = step?.name_en ?? k.name;
      const sla = step?.sla_days ? `${step.sla_days} day${step.sla_days > 1 ? 's' : ''}` : '';
      nodes.push({
        id, kind: k.kind, name, x: +(b.getAttribute('x') ?? 0), y: +(b.getAttribute('y') ?? 0), w: +(b.getAttribute('width') ?? 0), h: +(b.getAttribute('height') ?? 0),
        lines: wrap(name, k.kind === 'decision' ? 24 : k.kind === 'end' || k.kind === 'start' ? 16 : 17, k.kind === 'end' ? 2 : 2), role: roleLabel(step?.role ?? null).replace(/^-$/, ''), sla, rank: 0,
      });
    }
    if (!nodes.length) return null;
    // Draw-in order follows the columns from left to right.
    const xs = [...new Set(nodes.map((n) => Math.round(n.x / 40)))].sort((a, b) => a - b);
    nodes.forEach((n) => (n.rank = xs.indexOf(Math.round(n.x / 40))));
    const pos = new Map(nodes.map((n) => [n.id, n]));
    const edges: Edge[] = [];
    for (const ed of Array.from(doc.getElementsByTagNameNS('*', 'BPMNEdge'))) {
      const id = ed.getAttribute('bpmnElement') ?? '';
      const f = flows.get(id);
      const pts = Array.from(ed.getElementsByTagNameNS('*', 'waypoint')).map((w) => [+(w.getAttribute('x') ?? 0), +(w.getAttribute('y') ?? 0)] as const);
      if (!f || pts.length < 2) continue;
      // Label sits on the longest segment.
      let best = 0, len = -1;
      for (let i = 0; i < pts.length - 1; i++) {
        const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (l > len) { len = l; best = i; }
      }
      const [a, b] = [pts[best], pts[best + 1]];
      const horizontal = Math.abs(b[1] - a[1]) < 1;
      const src = pos.get(f.source), tgt = pos.get(f.target);
      edges.push({
        id, source: f.source, target: f.target, d: 'M' + pts.map((p) => `${p[0]} ${p[1]}`).join(' L'),
        label: f.name.length > 26 ? f.name.slice(0, 25) + '…' : f.name, lx: (a[0] + b[0]) / 2 + (horizontal ? 0 : 8), ly: (a[1] + b[1]) / 2 + (horizontal ? -8 : 4),
        back: !!src && !!tgt && tgt.x < src.x, rank: src?.rank ?? 0,
      });
    }
    const allX = nodes.flatMap((n) => [n.x, n.x + n.w]).concat(edges.flatMap((e) => e.d.match(/-?\d+(\.\d+)?/g)!.filter((_, i) => i % 2 === 0).map(Number)));
    const allY = nodes.flatMap((n) => [n.y - (n.kind === 'decision' ? 40 : 0), n.y + n.h + (n.kind === 'end' || n.kind === 'start' ? 40 : 0)])
      .concat(edges.flatMap((e) => e.d.match(/-?\d+(\.\d+)?/g)!.filter((_, i) => i % 2 === 1).map(Number)));
    const x0 = Math.min(...allX) - 30, x1 = Math.max(...allX) + 30, y0 = Math.min(...allY) - 30, y1 = Math.max(...allY) + 24;
    return { nodes, edges, vb: `${x0} ${y0} ${x1 - x0} ${y1 - y0}`, w: x1 - x0 };
  }

  protected width(w: number) { return this.scale() === 1 ? '100%' : `${w * 0.8 * this.scale()}px`; }
  protected zoom(f: number) { this.scale.set(Math.min(2.5, Math.max(0.6, this.scale() * f))); }
  protected diamond(n: Node) {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    return `${cx},${n.y} ${n.x + n.w},${cy} ${cx},${n.y + n.h} ${n.x},${cy}`;
  }
  protected fields(s: Step | undefined) { return (s?.form ?? []).map((f) => f.label_en).join(', '); }

  protected show(n: Node, e: Event) {
    const t = (e.currentTarget as Element).getBoundingClientRect(), h = this.host.getBoundingClientRect();
    const x = Math.max(8, Math.min(t.left - h.left + t.width / 2 - 120, h.width - 248));
    this.tip.set({ x, y: t.bottom - h.top + 10, node: n, step: this.steps().find((s) => s.id === n.id) });
  }

  /** Draw the map again from nothing. */
  replay() {
    this.litNodes.set(new Set());
    this.litEdges.set(new Set());
    this.play.update((p) => p + 1);
  }

  /** Move a glowing token along the route a test application took, lighting each step it passes. */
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
    const toEnd = g.edges.find((e) => e.source === last && g.nodes.find((n) => n.id === e.target)?.kind === 'end');
    if (toEnd) ids.push(toEnd.target);
    const rm = reducedMotion();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, rm ? 0 : ms));
    for (let i = 0; i < ids.length; i++) {
      lit.add(ids[i]); this.litNodes.set(new Set(lit));
      await wait(220);
      const e = g.edges.find((x) => x.source === ids[i] && x.target === ids[i + 1]);
      if (!e) continue;
      litE.add(e.id); this.litEdges.set(new Set(litE));
      const path = this.host.querySelector<SVGPathElement>(`path[data-edge="${CSS.escape(e.id)}"]`);
      if (!path || rm) continue;
      await new Promise<void>((done) => {
        const L = path.getTotalLength(), t0 = performance.now(), dur = 420;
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
