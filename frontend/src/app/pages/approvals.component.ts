import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDateTime, listApprovals, type ApprovalItem } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { DecisionFormComponent } from '../shared/decision-form.component';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { SpotlightDirective } from '../shared/motion';

/** Approver's queue (FR-007). The decision is recorded with the approver's name; makers can't approve their own work. */
@Component({
  standalone: true,
  selector: 'ff-approvals',
  imports: [RouterLink, AlertComponent, DecisionFormComponent, IconComponent, LoadingComponent, SpotlightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .item { padding: 22px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 24px; opacity: 0;
      animation: ff-up .7s var(--ease) forwards; animation-delay: calc(var(--i) * 80ms); }
    @media (max-width: 1000px) { .item { grid-template-columns: minmax(0, 1fr); } }
    .avatar { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font: 700 12px var(--f-display); color: #0a0f2a; flex: none;
      background: conic-gradient(from 200deg, #ff9a3c, #8b6cff, #4fd6ff, #ff9a3c); }
    blockquote { margin: 0; padding: 12px 14px; border-left: 3px solid var(--saffron); border-radius: 0 12px 12px 0; background: var(--panel-2); font-size: 13.5px; }
  `,
  template: `
    <div class="stack">
      <div class="reveal">
        <h1 class="h1"><span class="grad">Approvals</span></h1>
        <p class="sub">Workflows sent to you before they go live. Open one to see its map, steps and test run.</p>
      </div>
      @if (session.loaded() && !session.isApprover()) {
        <ff-alert kind="info" title="Only approvers can decide on workflows">Ask your administrator for the Approver role.</ff-alert>
      } @else {
        @if (error()) { <ff-alert kind="error" title="Approvals couldn't be loaded">{{ error() }}</ff-alert> }
        @if (items(); as items) {
          @for (a of items; track a.id; let i = $index) {
            <article class="card item" [style.--i]="i" ffSpotlight>
              <div class="stack" style="--gap:12px">
                <div class="row">
                  <span class="avatar" aria-hidden="true">{{ a.maker.slice(0, 2).toUpperCase() }}</span>
                  <div class="grow"><h2 class="h2">{{ a.processName }} <span class="muted" style="font-weight:500">v{{ a.version }}</span></h2>
                    <p class="tiny dim">Sent by {{ a.maker }}, {{ when(a.submittedAt) }}</p></div>
                </div>
                <div class="row">
                  @if (a.testStatus === 'PASSED') { <span class="pill pill-ok"><ff-icon name="beaker" [size]="12" />Test passed</span> }
                  @else { <span class="pill pill-bad"><ff-icon name="error" [size]="12" />Not tested</span> }
                  <span class="pill pill-violet"><ff-icon name="shield" [size]="12" />Maker ≠ checker</span>
                </div>
                @if (a.makerComment) { <blockquote>“{{ a.makerComment }}”</blockquote> }
                <a class="btn btn-ghost btn-sm" style="align-self:flex-start" [routerLink]="['/w', a.processKey]"><ff-icon name="flows" [size]="15" />Review the workflow<ff-icon class="nudge" name="arrow" [size]="15" /></a>
              </div>
              <ff-decision-form [approvalId]="a.id" (decided)="decided(a, $event)" />
            </article>
          } @empty {
            <div class="card empty reveal"><div class="orb"><ff-icon name="approve" [size]="26" /></div><b class="h2">All clear</b>
              <p class="muted small">When a process owner sends a workflow for approval, it appears here.</p></div>
          }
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
  protected readonly when = fmtDateTime;

  constructor() {
    listApprovals().then((a) => this.items.set(a)).catch((e) => this.error.set(errorText(e)));
  }

  protected decided(a: ApprovalItem, approved: boolean) {
    this.items.update((list) => (list ?? []).filter((x) => x.id !== a.id));
    this.session.refreshCounts();
    this.session.show(approved
      ? { title: `${a.processName} v${a.version} approved`, text: 'The owner can now make it live.' }
      : { title: `${a.processName} v${a.version} returned`, text: `Sent back to ${a.maker} with your comment.` });
  }
}
