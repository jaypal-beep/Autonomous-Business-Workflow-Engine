import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  fmtAgo, fmtDate, fmtHours, getInsights, listApprovals, listProcesses, listTasks,
  type ApprovalItem, type Insights, type ProcessRow, type TaskItem,
} from '../core/api';
import { Session } from '../core/session';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent } from '../shared/loading.component';
import { CountDirective, MagneticDirective } from '../shared/motion';
import { StatusTagComponent } from '../shared/tags.component';

/** The status trail from the SRS: Draft → Checked → Tested → Pending → Live. */
const TRAIL: { label: string; statuses: string[]; color: string }[] = [
  { label: 'Draft', statuses: ['DRAFT', 'RETURNED'], color: '#9aa3b5' },
  { label: 'Checked', statuses: ['CHECKED'], color: '#7db3ff' },
  { label: 'Tested', statuses: ['TESTED'], color: '#a891ff' },
  { label: 'In review', statuses: ['PENDING_APPROVAL', 'APPROVED'], color: '#ec6aa6' },
  { label: 'Live', statuses: ['LIVE'], color: '#22a35a' },
]
/** Business goal in the SRS: configuration took 3–10 days before; the target is 2 hours or less. */
const BASELINE = '3–10 days';

type Attention = { icon: string; tone: string; title: string; text: string; link: string; action: string; priority: 'High' | 'Medium' | 'Low' };
/** Icon and colour for an audit action in the activity feed. */
const ACTS: [RegExp, string, string][] = [
  [/approved/, 'check', 'ok'], [/returned/, 'undo', 'warn'], [/made live/, 'bolt', 'ok'], [/sent for approval/, 'send', 'violet'],
  [/drafted|generated/, 'sparkle', 'violet'], [/policy/, 'shield', 'info'], [/access/, 'lock', 'bad'],
];
type WfFilter = 'all' | 'progress' | 'live';
type Risk = { level: 'High' | 'Medium' | 'Low'; why: string };

/**
 * Role-based home (UX research 7.3 / 7.6, SRS FR-016 / S-10).
 * Owner: KPIs for own workflows, then drafts and returned items. Approver: pending approvals with age and risk.
 * Admin / auditor: platform KPIs, activity and system status. Officers and citizens go to tasks or services.
 */
@Component({
  standalone: true,
  selector: 'ff-home',
  imports: [RouterLink, IconComponent, LoadingComponent, CountDirective, MagneticDirective, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .top { display: grid; grid-template-columns: minmax(0, 1.3fr) repeat(3, minmax(0, 1fr)); gap: 20px; }
    .top.appr { grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)); }
    .mid { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); gap: 20px; align-items: stretch; }
    .mid.solo { grid-template-columns: minmax(0, 1fr); }
    @media (max-width: 1280px) { .top { grid-template-columns: repeat(3, minmax(0, 1fr)); } .top > .kpi-main { grid-column: 1 / -1; }
      .top.appr { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 1080px) { .mid { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 700px) { .top, .top.appr { grid-template-columns: minmax(0, 1fr); } }

    /* Time to go live (the SRS headline metric) */
    .kpi-main { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
    .big { font: 600 40px/1 var(--f-display); letter-spacing: -.04em; }
    .big small { font: 500 14px var(--f-body); letter-spacing: 0; color: var(--muted); margin-left: 6px; }
    .meter { position: relative; height: 10px; border-radius: 99px; background: var(--panel-3); }
    .meter i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: var(--ok); min-width: 6px;
      transform-origin: left; animation: ff-grow-x 1.1s var(--ease) both; }
    .meter i.over { background: #f08a24; }
    .meter .t { position: absolute; top: -5px; bottom: -5px; width: 2px; border-radius: 2px; background: var(--text); }
    .scale { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--dim); }
    .base { font-size: 12.5px; color: var(--muted); padding-top: 12px; border-top: 1px dashed var(--line-2); display: flex; gap: 6px; align-items: center; }
    .base b { color: var(--text); }
    .base .gain { margin-left: auto; font-weight: 700; color: var(--ok); white-space: nowrap; }
    .none-yet { font-size: 13.5px; color: var(--muted); }

    /* Pipeline: a mini board, one column per stage of the status trail. */
    .board { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
    .col { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px; border-radius: 16px; background: var(--panel-2); }
    .col-h { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; padding: 2px 2px 8px;
      border-bottom: 2px solid var(--c); margin-bottom: 2px; }
    .col-h i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); flex: none; }
    .col-h .cnt { margin-left: auto; min-width: 22px; height: 20px; padding: 0 7px; border-radius: 99px; display: grid; place-items: center;
      font-size: 11.5px; background: var(--panel); border: 1px solid var(--line); color: var(--muted); }
    .wcard { display: block; padding: 10px 12px; border-radius: 12px; background: var(--panel); border: 1px solid var(--line); box-shadow: var(--shadow-s);
      text-decoration: none; color: inherit; transition: transform .3s var(--spring), border-color .3s, box-shadow .3s; }
    .wcard:hover { transform: translateY(-2px); border-color: var(--line-2); box-shadow: var(--shadow); }
    .wcard b { display: block; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .wcard small { display: flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 11.5px; color: var(--dim); }
    .wcard .rt { font-size: 10.5px; font-weight: 600; padding: 1px 7px; border-radius: 99px; color: var(--warn); background: var(--warn-bg); }
    .wcard.back { border-left: 3px solid #ff8a3d; }
    .none { padding: 14px 8px; border-radius: 12px; border: 1.5px dashed var(--line-2); text-align: center; font-size: 12px; color: var(--dim); }
    .more { font-size: 12px; color: var(--muted); text-decoration: none; padding: 2px 4px; }
    .more:hover { color: var(--text); }
    @media (max-width: 1080px) { .board { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 640px) { .board { grid-template-columns: minmax(0, 1fr); } }

    /* Card header */
    .ch { display: flex; align-items: center; gap: 12px; padding: 18px 20px 12px; }
    .ch h2 { display: flex; align-items: center; gap: 8px; }

    /* Needs attention */
    .att { list-style: none; margin: 0; padding: 0 10px 10px; }
    .att li a { display: flex; align-items: center; gap: 14px; padding: 12px 10px; border-radius: 14px; text-decoration: none; color: inherit;
      transition: background .25s; }
    .att li a:hover { background: var(--panel-2); }
    .att li + li { border-top: 1px solid var(--line); }
    .att li:hover + li, .att li:hover { border-color: transparent; }
    .ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; flex: none; }
    .ic.warn { background: var(--warn-bg); color: var(--warn); }
    .ic.bad { background: var(--bad-bg); color: var(--bad); }
    .ic.violet { background: rgba(122,92,255,.12); color: var(--violet-2); }
    .ic.info { background: var(--info-bg); color: var(--cyan); }
    .ic.ok { background: var(--ok-bg); color: var(--ok); }
    .att .t { min-width: 0; flex: 1; }
    .att .t b { display: block; font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .att .t small { display: block; margin-top: 2px; font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .prio { font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 99px; flex: none; }
    .prio.High { color: var(--bad); background: var(--bad-bg); }
    .prio.Medium { color: var(--warn); background: var(--warn-bg); }
    .prio.Low { color: var(--muted); background: var(--panel-3); }
    .act { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 10px; font-size: 12.5px; font-weight: 600;
      border: 1px solid var(--line-2); background: var(--panel); transition: background .25s, color .25s, border-color .25s; }
    .att li a:hover .act { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
    .att li a:hover .act ff-icon { transform: translateX(2px); }
    .act ff-icon { transition: transform .3s var(--spring); }

    .att-card { display: flex; flex-direction: column; }
    .ai-foot { margin: auto 20px 20px; display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 16px;
      background: linear-gradient(120deg, rgba(255,179,107,.14), rgba(255,127,181,.12) 50%, rgba(139,108,255,.14)); border: 1px solid var(--line); }
    .ai-foot b { display: block; font-size: 13px; font-weight: 600; }
    .ai-foot small { display: block; font-size: 12px; color: var(--muted); margin-top: 2px; }
    .ai-ic { width: 36px; height: 36px; border-radius: 12px; flex: none; display: grid; place-items: center; color: #fff;
      background: linear-gradient(140deg, #ff9f5a, #ff6fa8 55%, #8b6cff); }
    @media (max-width: 640px) {
      .ai-foot { flex-wrap: wrap; } .ai-foot .btn { width: 100%; justify-content: center; }
      .prio { display: none; } .att li a { gap: 10px; padding: 12px 6px; }
      .ch { flex-wrap: wrap; } .ch > .grow { flex-basis: 100%; }
    }

    /* Recent activity */
    .acts { list-style: none; margin: 0; padding: 0 10px 10px; }
    .acts li { display: flex; align-items: center; gap: 12px; padding: 11px 10px; border-radius: 14px; transition: background .25s; }
    .acts li:hover { background: var(--panel-2); }
    .acts li + li { border-top: 1px solid var(--line); }
    .who { position: relative; width: 38px; height: 38px; border-radius: 50%; flex: none; display: grid; place-items: center;
      font: 600 12px var(--f-display); color: #fff; }
    .who.a { background: linear-gradient(150deg, #a891ff, #6a48f5); }
    .who.b { background: linear-gradient(150deg, #7db3ff, #2f6bff); }
    .who.c { background: linear-gradient(150deg, #ffbf7d, #ff7a2f); }
    .who.d { background: linear-gradient(150deg, #f9a8cf, #e7609d); }
    .who.ai { background: linear-gradient(140deg, #ff9f5a, #ff6fa8 55%, #8b6cff); }
    .badge { position: absolute; right: -4px; bottom: -4px; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center;
      border: 2px solid var(--panel); }
    .badge.ok { background: #22a35a; color: #fff; } .badge.warn { background: #ff8a3d; color: #fff; } .badge.violet { background: #7a5cff; color: #fff; }
    .badge.info { background: #2f9bd6; color: #fff; } .badge.bad { background: #e5484d; color: #fff; }
    .acts .tx { min-width: 0; flex: 1; }
    .acts .tx p { margin: 0; font-size: 13px; line-height: 1.4; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .acts .tx p b { color: var(--text); font-weight: 600; }
    .acts .tx small { display: block; margin-top: 2px; font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .acts time { flex: none; font-size: 11.5px; color: var(--dim); white-space: nowrap; }

    /* Workflows table */
    .seg-s { display: inline-flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--panel-2); border: 1px solid var(--line); }
    .seg-s button { border: 0; background: transparent; font: 500 12.5px var(--f-body); color: var(--muted); padding: 6px 12px; border-radius: 9px; cursor: pointer; }
    .seg-s button.on { background: var(--panel); color: var(--text); box-shadow: var(--shadow-s); font-weight: 600; }
    .seg-s button span { color: var(--dim); margin-left: 4px; font-weight: 500; }
    .wt td { padding: 14px 16px; }
    .wt-wrap { padding: 0 12px 8px; }
    .wf-ic { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; color: #fff; flex: none; background: linear-gradient(150deg, #a891ff, #6a48f5); }
    .wf-ic.live { background: linear-gradient(150deg, #4fcf7f, #1e9a52); }
    .wf-name { display: flex; align-items: center; gap: 12px; text-decoration: none; color: inherit; }
    .wf-name b { display: block; font-weight: 600; font-size: 13.5px; white-space: nowrap; }
    .wf-name small { font-size: 11.5px; color: var(--dim); font-family: var(--f-mono, ui-monospace, monospace); }
    tr:hover .wf-name b { text-decoration: underline; text-underline-offset: 3px; }
    .vers { display: flex; gap: 6px; flex-wrap: wrap; }
    .v-chip { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 8px; background: var(--panel-2); border: 1px solid var(--line); white-space: nowrap; }
    .v-chip.live { color: var(--ok); background: var(--ok-bg); border-color: transparent; }
    .ttl { display: flex; flex-direction: column; gap: 5px; min-width: 96px; }
    .ttl b { font-size: 13px; font-weight: 600; }
    .ttl .m { height: 5px; border-radius: 99px; background: var(--panel-3); overflow: hidden; }
    .ttl .m i { display: block; height: 100%; border-radius: inherit; background: var(--ok); }
    .ttl.over b { color: var(--warn); } .ttl.over .m i { background: #ff8a3d; }
    .go { width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; color: var(--dim); transition: background .25s, color .25s, transform .35s var(--spring); }
    tr:hover .go { background: var(--ink); color: var(--ink-text); transform: translateX(2px); }
  `,
  template: `
    @if (!session.loaded() || !session.isStaff()) {
      <ff-loading label="Opening FlowForge" />
    } @else {
      <div class="stack">
        <div class="page-head">
          <div class="reveal">
            <p class="eyebrow">{{ today }} · {{ scopeAll() ? 'All departments' : 'Your workflows' }}</p>
            <h1 class="h1" style="margin-top:4px">{{ greeting() }}, {{ firstName() }}</h1>
          </div>
          <div class="row reveal" style="--i:1">
            @if (approverHome()) {
              <a routerLink="/workflows" class="btn btn-ghost">All workflows</a>
              <a routerLink="/approvals" class="btn btn-primary" ffMagnetic><ff-icon name="approve" [size]="16" />Open approvals</a>
            } @else {
              <a routerLink="/workflows" class="btn btn-ghost">All workflows</a>
              @if (session.isOwner()) { <a routerLink="/new" class="btn btn-primary" ffMagnetic><ff-icon name="sparkle" [size]="16" />Forge a workflow</a> }
            }
          </div>
        </div>

        @if (approverHome()) {
          <!-- Approver: pending approvals with age and risk come first. -->
          <div class="top appr">
            <section class="card card-pad reveal" style="--i:2" aria-labelledby="h-appr">
              <div class="row spread" style="margin-bottom:4px">
                <h2 id="h-appr" class="h2">Waiting for your decision @if (approvals().length) { <span class="badge-n" style="margin-left:6px">{{ approvals().length }}</span> }</h2>
                <a routerLink="/approvals" class="link small">View all</a>
              </div>
              @for (a of approvalRows(); track a.id; let first = $first) {
                <div class="row-i">
                  <span class="ic violet"><ff-icon name="approve" [size]="16" /></span>
                  <div class="grow" style="min-width:0"><b>{{ a.processName }} v{{ a.version }}</b><small>From {{ a.maker }} · {{ a.risk.why }}</small></div>
                  <div class="pills">
                    <span class="pill pill-neutral">{{ ago(a.submittedAt) }}</span>
                    <span [class]="'pill ' + (a.risk.level === 'High' ? 'pill-bad' : a.risk.level === 'Medium' ? 'pill-warn' : 'pill-ok')">{{ a.risk.level }} risk</span>
                  </div>
                  <a routerLink="/approvals" [class]="first ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'">Review</a>
                </div>
              } @empty {
                <div class="empty" style="padding:28px 8px"><div class="orb"><ff-icon name="check" [size]="24" [stroke]="2.4" /></div>
                  <b>Nothing waiting</b><p class="small muted">New requests appear here and on the bell.</p></div>
              }
            </section>
            <a routerLink="/approvals" class="tile tile-pink reveal" style="--i:3">
              <span class="k">Waiting for you <span class="ib"><ff-icon name="approve" [size]="16" /></span></span>
              <span class="v" [ffCount]="approvals().length">0</span>
              <span class="foot"><span class="chip-w"><ff-icon name="shield" [size]="11" />Maker ≠ checker</span></span>
            </a>
            <a routerLink="/approvals" class="tile tile-orange reveal" style="--i:4">
              <span class="k">Oldest request <span class="ib"><ff-icon name="clock" [size]="16" /></span></span>
              <span class="v">{{ oldestWait() }}</span>
              <span class="foot">waiting since it was sent</span>
            </a>
          </div>
        } @else {
          <!-- Owner / admin / auditor: SRS S-10 KPIs. -->
          <div class="top">
            <section class="card kpi-main reveal" style="--i:2" aria-labelledby="h-time">
              <div class="row spread">
                <h2 id="h-time" class="h3">Time to go live</h2>
                @if (median() !== null) {
                  <span [class]="'pill ' + (onTarget() ? 'pill-ok' : 'pill-warn')">{{ onTarget() ? 'On target' : 'Above target' }}</span>
                }
              </div>
              @if (median() !== null) {
                <div>
                  <div class="big">{{ medianText() }}<small>median</small></div>
                  <p class="small muted" style="margin-top:6px">{{ liveCount() }} of {{ allCount() }} {{ allCount() === 1 ? 'workflow' : 'workflows' }} live · target {{ hours(target()) }}</p>
                </div>
                <div>
                  <div class="meter" role="img" [attr.aria-label]="'Median ' + medianText() + ' against a target of ' + hours(target())">
                    <i [class.over]="!onTarget()" [style.width.%]="meterPct()"></i>
                    <span class="t" [style.left.%]="targetPct()" title="Target"></span>
                  </div>
                  <div class="scale" style="margin-top:6px"><span>0</span><span>target {{ hours(target()) }}</span><span>{{ hours(meterMax()) }}</span></div>
                </div>
              } @else {
                <div>
                  <div class="big">-</div>
                  <p class="none-yet" style="margin-top:8px">No workflow has gone live yet · target {{ hours(target()) }}</p>
                </div>
              }
              <p class="base"><ff-icon name="clock" [size]="14" /><span>Before FlowForge: <b>{{ baseline }}</b> per workflow</span>@if (gain(); as g) { <span class="gain">{{ g }}</span> }</p>
            </section>

            <a routerLink="/workflows" class="tile tile-green reveal" style="--i:3">
              <span class="k">First-pass validity <span class="ib"><ff-icon name="check" [size]="16" [stroke]="2.6" /></span></span>
              <span class="v"><span [ffCount]="firstPassPct()">0</span>%</span>
              <span class="foot"><span class="chip-w" style="white-space:nowrap">{{ insights()?.firstPass?.passed ?? 0 }} of {{ insights()?.firstPass?.total ?? 0 }}</span>passed checks first time</span>
            </a>
            <a routerLink="/services" class="tile tile-violet reveal" style="--i:4">
              <span class="k">Deployments <span class="ib"><ff-icon name="bolt" [size]="16" /></span></span>
              <span class="v" [ffCount]="insights()?.deployments30d ?? 0">0</span>
              <span class="foot"><span class="chip-w">30 days</span>versions made live</span>
            </a>
            <a routerLink="/workflows" class="tile tile-orange reveal" style="--i:5">
              <span class="k">Rejections <span class="ib"><ff-icon name="undo" [size]="16" /></span></span>
              <span class="v" [ffCount]="insights()?.rejections30d ?? 0">0</span>
              <span class="foot"><span class="chip-w">30 days</span>returned by approvers</span>
            </a>
          </div>
        }

        <!-- Status trail (SRS 4.1) as a board: which workflow is at which stage. -->
        <section class="card card-pad stack reveal" style="--i:6;--gap:16px" aria-labelledby="h-trail">
          <div class="row spread">
            <div>
              <h2 id="h-trail" class="h2">Pipeline</h2>
            </div>
            <a routerLink="/workflows" class="link small">All workflows</a>
          </div>
          <div class="board">
            @for (c of board(); track c.label) {
              <div class="col" [style.--c]="c.color" role="group" [attr.aria-label]="c.label + ', ' + c.items.length">
                <div class="col-h"><i></i>{{ c.label }}<span class="cnt">{{ c.items.length }}</span></div>
                @for (w of c.items.slice(0, 3); track w.key) {
                  <a class="wcard" [class.back]="w.status === 'RETURNED'" [routerLink]="['/w', w.key]">
                    <b>{{ w.name }}</b>
                    <small>
                      @if (w.status === 'RETURNED') { <span class="rt">Returned</span> }
                      @else if (w.status === 'APPROVED') { <span class="rt" style="color:var(--ok);background:var(--ok-bg)">Approved</span> }
                      v{{ w.latest_version ?? '-' }} · {{ ago(w.updated_at) }}
                    </small>
                  </a>
                } @empty {
                  <div class="none">None</div>
                }
                @if (c.items.length > 3) { <a routerLink="/workflows" class="more">+{{ c.items.length - 3 }} more</a> }
              </div>
            }
          </div>
        </section>

        <div class="mid" [class.solo]="!showAttention()">
          @if (showAttention()) {
            <section class="card reveal att-card" style="--i:7" aria-labelledby="h-att">
              <div class="ch">
                <div class="grow">
                  <h2 id="h-att" class="h2">Needs attention @if (attention().length) { <span class="badge-n">{{ attention().length }}</span> }</h2>
                </div>
                <a routerLink="/workflows" class="link small">View all</a>
              </div>
              @if (attention().length) {
                <ul class="att">
                  @for (a of attention(); track a.title) {
                    <li><a [routerLink]="a.link">
                      <span [class]="'ic ' + a.tone"><ff-icon [name]="a.icon" [size]="17" /></span>
                      <span class="t"><b>{{ a.title }}</b><small>{{ a.text }}</small></span>
                      <span [class]="'prio ' + a.priority">{{ a.priority }}</span>
                      <span class="act">{{ a.action }}<ff-icon name="arrow" [size]="13" /></span>
                    </a></li>
                  }
                </ul>
              } @else {
                <div class="empty" style="padding:24px 8px 32px"><div class="orb"><ff-icon name="check" [size]="24" [stroke]="2.4" /></div>
                  <b>All clear</b><p class="small muted">No drafts or returned workflows waiting on you.</p></div>
              }
              @if (session.isOwner()) {
                <div class="ai-foot">
                  <span class="ai-ic"><ff-icon name="sparkle" [size]="16" /></span>
                  <span class="grow"><b>Let Forge AI help</b><small>Describe a change in plain words, e.g. "add a fire NOC step for big shops".</small></span>
                  <a routerLink="/new" class="btn btn-ai btn-sm">Ask Forge AI</a>
                </div>
              }
            </section>
          }

          <section class="card reveal" style="--i:8" aria-labelledby="h-act">
            <div class="ch">
              <div class="grow"><h2 id="h-act" class="h2">Recent activity</h2></div>
              @if (session.isAdmin()) { <a routerLink="/admin/audit" class="link small">Audit log</a> }
            </div>
            @if (events().length) {
              <ul class="acts">
                @for (e of events(); track $index) {
                  <li>
                    <span [class]="'who ' + e.hue" aria-hidden="true">{{ e.actor === 'Forge AI' ? 'AI' : initials(e.actor) }}
                      <span [class]="'badge ' + e.tone"><ff-icon [name]="e.icon" [size]="10" [stroke]="2.6" /></span></span>
                    <div class="tx">
                      <p><b>{{ e.actor }}</b> {{ e.action }}</p>
                      <small>{{ e.target }}@if (e.detail) { · {{ e.detail }} }</small>
                    </div>
                    <time [attr.datetime]="e.at">{{ e.when }}</time>
                  </li>
                }
              </ul>
            } @else {
              <p class="small muted" style="padding:4px 20px 20px">No activity yet.</p>
            }
          </section>
        </div>

        <section class="card reveal" style="--i:9" aria-labelledby="h-list">
          <div class="ch" style="align-items:center;flex-wrap:wrap">
            <div class="grow">
              <h2 id="h-list" class="h2">{{ approverHome() ? 'Live services' : 'Workflows' }}</h2>
            </div>
            @if (!approverHome()) {
              <div class="seg-s" role="group" aria-label="Filter workflows">
                <button type="button" [class.on]="wfFilter() === 'all'" [attr.aria-pressed]="wfFilter() === 'all'" (click)="wfFilter.set('all')">All<span>{{ wfCounts().all }}</span></button>
                <button type="button" [class.on]="wfFilter() === 'progress'" [attr.aria-pressed]="wfFilter() === 'progress'" (click)="wfFilter.set('progress')">In progress<span>{{ wfCounts().progress }}</span></button>
                <button type="button" [class.on]="wfFilter() === 'live'" [attr.aria-pressed]="wfFilter() === 'live'" (click)="wfFilter.set('live')">Live<span>{{ wfCounts().live }}</span></button>
              </div>
            }
            <a routerLink="/workflows" class="btn btn-ghost btn-sm">View all</a>
          </div>
          <div class="table-wrap wt-wrap">
            <table class="table table-ink wt">
              <caption class="sr-only">Workflows with status, versions, last deployment and time to go live</caption>
              <thead><tr><th>Workflow</th><th>Status</th><th>Versions</th><th>Last deployed</th><th>Time to live</th><th>Updated</th><th><span class="sr-only">Open</span></th></tr></thead>
              <tbody>
                @for (r of list(); track r.key) {
                  <tr>
                    <td><a class="wf-name" [routerLink]="['/w', r.key]"><span class="wf-ic" [class.live]="r.status === 'LIVE'"><ff-icon [name]="r.status === 'LIVE' ? 'bolt' : 'flows'" [size]="17" /></span>
                      <span><b>{{ r.name }}</b><small>{{ r.key }}</small></span></a></td>
                    <td><ff-status-tag [status]="r.status" /></td>
                    <td><div class="vers"><span class="v-chip">v{{ r.latest_version ?? '-' }}</span>@if (r.live_version) { <span class="v-chip live">Live v{{ r.live_version }}</span> }</div></td>
                    <td class="small muted">{{ date(deployedAt(r.key)) }}</td>
                    <td>
                      @if (configHours(r.key); as h) {
                        <div class="ttl" [class.over]="h > target()"><b>{{ hours(h) }}</b><span class="m"><i [style.width.%]="meterW(h)"></i></span></div>
                      } @else { <span class="small dim">Not live yet</span> }
                    </td>
                    <td class="small muted">{{ ago(r.updated_at) }}</td>
                    <td style="text-align:right"><a class="go" [routerLink]="['/w', r.key]" [attr.aria-label]="'Open ' + r.name"><ff-icon name="arrow" [size]="15" /></a></td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="muted" style="text-align:center;padding:28px">No workflows here.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      </div>
    }
  `,
})
export class HomeComponent {
  protected readonly session = inject(Session);
  protected readonly rows = signal<ProcessRow[]>([]);
  protected readonly tasks = signal<TaskItem[]>([]);
  protected readonly approvals = signal<ApprovalItem[]>([]);
  protected readonly insights = signal<Insights | null>(null);
  protected readonly baseline = BASELINE;
  protected readonly date = fmtDate;
  protected readonly ago = (iso: string | null | undefined) => fmtAgo(iso);
  protected readonly hours = fmtHours;
  protected readonly today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'short' }).format(new Date());

  /** Approvers who do not also own or run the platform get the approval-first home. */
  protected readonly approverHome = computed(() => this.session.isApprover() && !this.session.isOwner() && !this.session.isAdmin());
  protected readonly showAttention = computed(() => this.session.isOwner() || this.session.isAdmin());
  protected readonly scopeAll = computed(() => (this.insights()?.scope ?? (this.session.isOwner() && !this.session.isAdmin() ? 'OWN' : 'ALL')) === 'ALL');
  protected readonly firstName = computed(() => this.session.displayName().split(' ')[0]);

  // KPIs
  protected readonly median = computed(() => this.insights()?.configTime.medianHours ?? null);
  protected readonly target = computed(() => this.insights()?.configTime.targetHours ?? 2);
  protected readonly onTarget = computed(() => (this.median() ?? Infinity) <= this.target());
  protected readonly meterMax = computed(() => Math.max(this.target() * 2, Math.ceil(this.median() ?? 0)));
  protected readonly meterPct = computed(() => Math.min(100, ((this.median() ?? 0) / this.meterMax()) * 100));
  /** The API rounds to 0.1 h, so 0 means "under 6 minutes", not "no time". */
  protected readonly medianText = computed(() => { const m = this.median(); return m === null ? '-' : m < 0.1 ? '< 6 min' : this.hours(m); });
  protected readonly allCount = computed(() => this.insights()?.processes.length ?? 0);
  protected readonly liveCount = computed(() => (this.insights()?.processes ?? []).filter((p) => p.configHours != null).length);
  /** Against the low end of the old 3–10 days (72 h), so the claim is never overstated. */
  protected readonly gain = computed(() => {
    const m = this.median();
    if (m === null) return null;
    const x = Math.round(72 / Math.max(m, 0.1));
    return x >= 2 ? (x >= 100 ? 'Over 100× faster' : `${x}× faster`) : null;
  });
  protected readonly targetPct = computed(() => (this.target() / this.meterMax()) * 100);
  protected readonly firstPassPct = computed(() => {
    const f = this.insights()?.firstPass;
    return f && f.total ? Math.round((f.passed / f.total) * 100) : 0;
  });

  protected readonly trail = computed(() => {
    const total = this.rows().length;
    return TRAIL.map((t) => {
      const count = this.rows().filter((r) => t.statuses.includes(r.status)).length;
      return { label: t.label, color: t.color, count, pct: total ? Math.round((count / total) * 100) : 0 };
    });
  });
  protected readonly board = computed(() => TRAIL.map((t) => ({
    label: t.label, color: t.color,
    items: this.rows().filter((r) => t.statuses.includes(r.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
  })));
  protected readonly trailLabel = computed(() => this.trail().map((t) => t.label + ' ' + t.count).join(', '));
  protected readonly returned = computed(() => this.rows().filter((r) => r.status === 'RETURNED').length);
  protected readonly activity = computed(() => (this.insights()?.activity ?? []).slice(0, 5));
  /** Activity rows: who, what, when; each person gets a stable avatar colour. */
  protected readonly events = computed(() => this.activity().map((e) => {
    const hit = ACTS.find(([re]) => re.test(e.action));
    return { ...e, icon: hit?.[1] ?? 'edit', tone: hit?.[2] ?? 'info', when: fmtAgo(e.at), hue: this.hue(e.actor) };
  }));
  private hue(name: string) {
    if (name === 'Forge AI') return 'ai';
    let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 4;
    return ['a', 'b', 'c', 'd'][h];
  }
  protected readonly wfFilter = signal<WfFilter>('all');
  protected readonly wfCounts = computed(() => ({
    all: this.rows().length, live: this.rows().filter((r) => r.live_version).length,
    progress: this.rows().filter((r) => r.status !== 'LIVE').length,
  }));

  /** Approver home lists live services; everyone else sees the latest changed workflows. */
  protected readonly list = computed(() => {
    const f = this.wfFilter();
    const r = this.approverHome() ? this.rows().filter((x) => x.live_version)
      : this.rows().filter((x) => f === 'all' || (f === 'live' ? !!x.live_version : x.status !== 'LIVE'));
    return [...r].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6);
  });
  protected meterW(h: number) { return Math.min(100, (h / (this.target() * 2)) * 100); }
  private readonly byKey = computed(() => new Map((this.insights()?.processes ?? []).map((p) => [p.key, p])));
  protected deployedAt(key: string) { return this.byKey().get(key)?.lastDeployedAt ?? null; }
  protected configHours(key: string) { return this.byKey().get(key)?.configHours ?? null; }

  protected readonly approvalRows = computed(() =>
    [...this.approvals()].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)).map((a) => ({ ...a, risk: this.risk(a) })));
  protected readonly oldestWait = computed(() => {
    const first = this.approvalRows()[0];
    return first ? fmtAgo(first.submittedAt).replace(' ago', '') : '-';
  });

  protected readonly attention = computed<Attention[]>(() => {
    const list: Attention[] = [];
    for (const r of this.rows().filter((x) => x.status === 'RETURNED').slice(0, 2))
      list.push({ icon: 'undo', tone: 'warn', title: `${r.name} was returned`, text: 'The approver asked for changes', link: `/w/${r.key}`, action: 'Fix', priority: 'High' });
    for (const r of this.rows().filter((x) => x.status === 'DRAFT' || x.status === 'CHECKED').slice(0, 2))
      list.push({ icon: 'beaker', tone: 'info', title: `${r.name} is not tested yet`, text: `Version ${r.latest_version ?? '-'} · run the test cases`, link: `/w/${r.key}`, action: 'Test', priority: 'Medium' });
    for (const r of this.rows().filter((x) => x.status === 'TESTED').slice(0, 1))
      list.push({ icon: 'approve', tone: 'violet', title: `${r.name} is ready to send`, text: 'Tests passed · send for approval', link: `/w/${r.key}`, action: 'Send', priority: 'Low' });
    for (const r of this.rows().filter((x) => x.status === 'APPROVED').slice(0, 1))
      list.push({ icon: 'bolt', tone: 'ok', title: `${r.name} is approved`, text: 'Make it live for citizens', link: `/w/${r.key}`, action: 'Go live', priority: 'Medium' });
    const late = this.tasks().filter((t) => t.overdue);
    if (late.length) list.push({ icon: 'clock', tone: 'bad', title: `${late.length} task${late.length === 1 ? '' : 's'} overdue`,
      text: `${late[0].name} · ${late[0].reference}`, link: '/tasks', action: 'Open', priority: 'High' });
    const rank = { High: 0, Medium: 1, Low: 2 };
    return list.sort((a, b) => rank[a.priority] - rank[b.priority]).slice(0, 5);
  });

  protected readonly greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
  protected initials(name: string) { return name.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(); }

  /** Risk of a pending approval: a missing or failed test is high, a long wait is medium. */
  private risk(a: ApprovalItem): Risk {
    if (a.testStatus !== 'PASSED') return { level: 'High', why: a.testStatus ? 'Test failed' : 'Not tested' };
    const days = (Date.now() - new Date(a.submittedAt).getTime()) / 86400000;
    if (days >= 2) return { level: 'Medium', why: 'Test passed · waiting long' };
    return { level: 'Low', why: 'Test passed' };
  }

  constructor() {
    const router = inject(Router);
    effect(() => {
      if (!this.session.loaded()) return;
      if (this.session.isStaff()) {
        listProcesses().then((r) => this.rows.set(r)).catch(() => this.rows.set([]));
        getInsights().then((i) => this.insights.set(i)).catch(() => this.insights.set(null));
        if (this.session.isOwner() || this.session.isAdmin()) listTasks().then((t) => this.tasks.set(t)).catch(() => this.tasks.set([]));
        if (this.session.isApprover()) listApprovals().then((a) => this.approvals.set(a)).catch(() => this.approvals.set([]));
        return;
      }
      const me = this.session.me();
      router.navigateByUrl(me?.groups.some((g) => g !== 'APPLICANT') ? '/tasks' : '/services', { replaceUrl: true });
    }, { allowSignalWrites: true });
  }
}
