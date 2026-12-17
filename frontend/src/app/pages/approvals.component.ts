import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtAgo, listApprovals, type ApprovalItem } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { DecisionFormComponent } from '../shared/decision-form.component';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent, errorText } from '../shared/loading.component';

const AVATAR = ['#7a5cff', '#2f7bf6', '#f08a24', '#e5508f', '#13a89e', '#22a35a'];

/**
 * Approver's queue (SRS S-06, FR-007). Each submission opens its review pack in the studio
 * (map, forms, rules, checks, test run, version compare). The decision is recorded with the
 * approver's name; makers can't approve their own work (GR-02, checked on the server).
 */
@Component({
  standalone: true,
  selector: 'ff-approvals',
  imports: [RouterLink, AlertComponent, DecisionFormComponent, IconComponent, LoadingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .fact { display: flex; align-items: center; gap: 14px; padding: 16px; }
    .fi { width: 42px; height: 42px; border-radius: 13px; display: grid; place-items: center; flex: none; color: var(--c); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
    .fact b { display: block; font: 700 22px var(--f-display); line-height: 1.1; }
    .fact span { font-size: 12.5px; color: var(--muted); }
    @media (max-width: 760px) { .facts { grid-template-columns: 1fr 1fr; } }
    .list { display: grid; gap: 16px; }
    .item { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); border-radius: 20px; overflow: hidden; }
    @media (max-width: 1000px) { .item { grid-template-columns: minmax(0, 1fr); } }
    .info { padding: 20px; display: flex; flex-direction: column; gap: 16px; }
    .decide { padding: 20px; background: var(--panel-2); border-left: 1px solid var(--line); }
    @media (max-width: 1000px) { .decide { border-left: 0; border-top: 1px solid var(--line); } }
    .top { display: flex; align-items: center; gap: 12px; }
    .ic { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; flex: none; color: #7a5cff; background: color-mix(in srgb, #7a5cff 12%, var(--panel)); }
    .top h2 { margin: 0; font: 600 18px var(--f-display); }
    .ver { font: 700 12px var(--f-display); padding: 3px 9px; border-radius: 8px; background: var(--panel-2); border: 1px solid var(--line-2); margin-left: 6px; vertical-align: 2px; }
    .by { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); margin-top: 4px; }
    .av { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font: 700 10px var(--f-display); color: #fff; flex: none; }
    .by b { color: var(--text); font-weight: 600; }
    .chips { display: flex; gap: 8px; flex-wrap: wrap; }
    .chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 12px; border-radius: 99px; font-size: 12.5px; font-weight: 600; }
    .chip.ok { background: var(--ok-bg); color: var(--ok); }
    .chip.bad { background: var(--bad-bg); color: var(--bad); }
    .chip.n { background: var(--panel-2); border: 1px solid var(--line); color: var(--text); }
    blockquote { margin: 0; padding: 12px 14px; border-radius: 12px; background: var(--panel-2); border: 1px solid var(--line); font-size: 13.5px; }
    .open { align-self: flex-start; }
  `,
  template: `
    <div class="stack" style="--gap:20px">
      <div class="head reveal">
        <h1 class="h1">Approvals @if (items(); as l) { <span class="dim" style="font-weight:500">{{ l.length }}</span> }</h1>
      </div>
      @if (session.loaded() && !session.isApprover()) {
        <ff-alert kind="info" title="Only approvers can decide on workflows">Ask your administrator for the Approver role.</ff-alert>
      } @else {
        @if (error()) { <ff-alert kind="error" title="Approvals couldn't be loaded">{{ error() }}</ff-alert> }
        @if (items(); as items) {
          <div class="facts reveal" style="--i:1">
            <div class="card fact" style="--c:#7a5cff"><span class="fi"><ff-icon name="approve" [size]="19" /></span><div><b>{{ items.length }}</b><span>Waiting</span></div></div>
            <div class="card fact" style="--c:#22a35a"><span class="fi"><ff-icon name="beaker" [size]="19" /></span><div><b>{{ facts().tested }}</b><span>Test passed</span></div></div>
            <div class="card fact" style="--c:#e5484d"><span class="fi"><ff-icon name="warn" [size]="19" /></span><div><b>{{ facts().untested }}</b><span>Not tested</span></div></div>
          </div>
          <div class="list reveal" style="--i:2">
            @for (a of items; track a.id) {
              <article class="card item">
                <div class="info">
                  <div class="top">
                    <span class="ic"><ff-icon name="flows" [size]="20" /></span>
                    <div style="min-width:0">
                      <h2>{{ a.processName }}<span class="ver">v{{ a.version }}</span></h2>
                      <div class="by"><span class="av" [style.background]="avatar(a.maker)" aria-hidden="true">{{ initials(a.maker) }}</span><b>{{ a.maker }}</b>· {{ ago(a.submittedAt) }}</div>
                    </div>
                  </div>
                  <div class="chips">
                    @if (a.testStatus === 'PASSED') { <span class="chip ok"><ff-icon name="beaker" [size]="13" />Test passed</span> }
                    @else { <span class="chip bad"><ff-icon name="error" [size]="13" />Not tested</span> }
                    <span class="chip n"><ff-icon name="shield" [size]="13" />Maker ≠ checker</span>
                  </div>
                  @if (a.makerComment) { <blockquote>“{{ a.makerComment }}”</blockquote> }
                  <a class="btn btn-ghost btn-sm open" [routerLink]="['/w', a.processKey]"><ff-icon name="flows" [size]="15" />Open review pack<ff-icon name="arrow" [size]="15" /></a>
                </div>
                <div class="decide"><ff-decision-form [approvalId]="a.id" (decided)="decided(a, $event)" /></div>
              </article>
            } @empty {
              <div class="card empty"><div class="orb"><ff-icon name="approve" [size]="24" /></div><b class="h2">All clear</b></div>
            }
          </div>
        } @else if (!error()) {
          <ff-loading label="Loading approvals" />
        }
      }
    </div>
  `,
})
export class ApprovalsComponent {
  protected readonly session = inject(Session);
  protected readonly items = signal<ApprovalItem[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly ago = fmtAgo;
  protected readonly facts = computed(() => {
    const l = this.items() ?? [];
    const tested = l.filter((a) => a.testStatus === 'PASSED').length;
    return { tested, untested: l.length - tested };
  });

  constructor() {
    listApprovals().then((a) => this.items.set(a)).catch((e) => this.error.set(errorText(e)));
  }

  protected initials(n: string) { return n.split(/[\s._-]+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase(); }
  protected avatar(n: string) { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return AVATAR[h % AVATAR.length]; }

  protected decided(a: ApprovalItem, approved: boolean) {
    this.items.update((list) => (list ?? []).filter((x) => x.id !== a.id));
    this.session.refreshCounts();
    this.session.show(approved
      ? { title: `${a.processName} v${a.version} approved`, text: 'The owner can now make it live.' }
      : { title: `${a.processName} v${a.version} returned`, text: `Sent back to ${a.maker} with your comment.` });
  }
}
