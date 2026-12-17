import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDateTime, listApprovals, type ApprovalItem } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { DecisionFormComponent } from '../shared/decision-form.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { TagComponent } from '../shared/tags.component';

/** Approver's queue (FR-007). The decision is recorded with the approver's name; makers can't approve their own work. */
@Component({
  standalone: true,
  selector: 'ff-approvals',
  imports: [RouterLink, AlertComponent, DecisionFormComponent, LoadingComponent, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <div>
        <h1 class="ux4g-heading-l-strong">Approvals</h1>
        <p class="ux4g-body-m-default ux4g-text-neutral-secondary">Workflows sent to you before they go live. Open one to see its diagram, steps and test run.</p>
      </div>
      @if (session.loaded() && !session.isApprover()) {
        <ff-alert kind="info" title="Only approvers can decide on workflows">Ask your administrator for the Approver role.</ff-alert>
      } @else {
        @if (notice()) { <ff-alert kind="success" title="Decision recorded">{{ notice() }}</ff-alert> }
        @if (error()) { <ff-alert kind="error" title="Approvals couldn't be loaded">{{ error() }}</ff-alert> }
        @if (items(); as items) {
          @if (items.length === 0) {
            <div class="ux4g-empty-state">
              <span class="ux4g-icon-outlined ux4g-empty-state-icon ux4g-text-primary" aria-hidden="true">task_alt</span>
              <div class="ux4g-empty-state-content">
                <h2 class="ux4g-title-l-strong">Nothing waiting for you</h2>
                <p class="ux4g-body-m-default">When a process owner sends a workflow for approval, it appears here.</p>
              </div>
            </div>
          }
          <ul class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
            @for (a of items; track a.id) {
              <li class="ux4g-card ux4g-card-outline">
                <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
                  <div class="ux4g-d-flex ux4g-jc-between ux4g-ai-center ux4g-flex-wrap ux4g-gap-s">
                    <h2 class="ux4g-heading-s-strong">
                      <a class="ux4g-text-link-m" [routerLink]="['/w', a.processKey]">{{ a.processName }}, version {{ a.version }}</a>
                    </h2>
                    @if (a.testStatus === 'PASSED') {
                      <ff-tag look="ux4g-tag-outline-success" icon="science">Test passed</ff-tag>
                    } @else {
                      <ff-tag look="ux4g-tag-filled-error" icon="error">Not tested</ff-tag>
                    }
                  </div>
                  <p class="ux4g-body-s-default ux4g-text-neutral-secondary">Sent by {{ a.maker }}, {{ when(a.submittedAt) }}</p>
                  @if (a.makerComment) { <p class="ux4g-body-m-default">“{{ a.makerComment }}”</p> }
                  <ff-decision-form [approvalId]="a.id" (decided)="decided(a, $event)" />
                </div>
              </li>
            }
          </ul>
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
  protected readonly notice = signal<string | null>(null);
  protected readonly when = fmtDateTime;

  constructor() {
    listApprovals().then((a) => this.items.set(a)).catch((e) => this.error.set(errorText(e)));
  }

  protected decided(a: ApprovalItem, approved: boolean) {
    this.items.update((list) => (list ?? []).filter((x) => x.id !== a.id));
    this.notice.set(`${a.processName} version ${a.version} ${approved ? 'approved. The owner can now make it live.' : 'returned to ' + a.maker + ' with your comment.'}`);
  }
}
