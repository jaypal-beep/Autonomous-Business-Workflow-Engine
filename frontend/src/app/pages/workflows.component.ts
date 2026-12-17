import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDateTime, getStatus, listProcesses, type ProcessRow, type Status } from '../core/api';
import { Session } from '../core/session';
import { LoadingComponent } from '../shared/loading.component';
import { StatusTagComponent } from '../shared/tags.component';

const COMPONENTS: [string, string][] = [['database', 'Database'], ['workflowEngine', 'Workflow engine'], ['aiService', 'AI assistant']];

@Component({
  standalone: true,
  selector: 'ff-workflows',
  imports: [NgTemplateOutlet, RouterLink, LoadingComponent, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <div class="ux4g-d-flex ux4g-jc-between ux4g-ai-center ux4g-flex-wrap ux4g-gap-m">
        <div>
          <h1 class="ux4g-heading-l-strong">Workflows</h1>
          <p class="ux4g-body-m-default ux4g-text-neutral-secondary">
            Describe a service in English or Gujarati. FlowForge drafts the workflow, checks it, and keeps every version.
          </p>
        </div>
        <ng-container [ngTemplateOutlet]="newButton" />
      </div>

      @if (rows(); as rows) {
        @if (rows.length === 0) {
          <div class="ux4g-empty-state">
            <span class="ux4g-icon-outlined ux4g-empty-state-icon ux4g-text-primary" aria-hidden="true">account_tree</span>
            <div class="ux4g-empty-state-content">
              <h2 class="ux4g-title-l-strong">Start your first workflow</h2>
              <p class="ux4g-body-m-default">Write how the service works today. You'll see a diagram and checks in about 10 seconds.</p>
            </div>
            <ng-container [ngTemplateOutlet]="newButton" />
          </div>
        } @else {
          <div class="ux4g-table-responsive ux4g-table-rounded">
            <table class="ux4g-table ux4g-table-m">
              <thead><tr><th>Workflow</th><th>Version</th><th>Live</th><th>Status</th><th>Last changed</th></tr></thead>
              <tbody>
                @for (r of rows; track r.key) {
                  <tr>
                    <td><a class="ux4g-text-link-m" [routerLink]="['/w', r.key]">{{ r.name }}</a></td>
                    <td>v{{ r.latest_version ?? '-' }}</td>
                    <td>{{ r.live_version ? 'v' + r.live_version : '-' }}</td>
                    <td><ff-status-tag [status]="r.status" /></td>
                    <td>{{ when(r.updated_at) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      } @else {
        <ff-loading label="Loading workflows" />
      }

      <section aria-labelledby="sys-status" class="ux4g-card ux4g-card-outline">
        <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
          <h2 id="sys-status" class="ux4g-title-s-strong">System status</h2>
          @if (status(); as st) {
            <ul class="ux4g-d-flex ux4g-flex-wrap ux4g-gap-x-s ux4g-gap-y-xs">
              @for (c of components; track c[0]) {
                <li>
                  <span class="{{ st[c[0]] === 'UP' ? 'ux4g-tag-outline-success' : 'ux4g-tag-outline-error' }} ux4g-tag-s">
                    <i class="ux4g-icon-outlined" aria-hidden="true">{{ st[c[0]] === 'UP' ? 'check_circle' : 'error' }}</i>
                    {{ c[1] }}: {{ st[c[0]] === 'UP' ? 'working' : 'not reachable' }}
                  </span>
                </li>
              }
            </ul>
          } @else {
            <p class="ux4g-body-s-default ux4g-text-neutral-secondary">Status is not available right now.</p>
          }
        </div>
      </section>
    </div>

    <ng-template #newButton>
      @if (session.isOwner()) {
        <a routerLink="/new" class="ux4g-btn ux4g-btn-primary ux4g-btn-m">
          <span class="ux4g-icon-outlined" aria-hidden="true">add</span>New workflow
        </a>
      }
    </ng-template>
  `,
})
export class WorkflowsComponent {
  protected readonly session = inject(Session);
  protected readonly rows = signal<ProcessRow[] | null>(null);
  protected readonly status = signal<Status | null>(null);
  protected readonly components = COMPONENTS;
  protected readonly when = fmtDateTime;

  constructor() {
    listProcesses().then((r) => this.rows.set(r)).catch(() => this.rows.set([]));
    getStatus().then((s) => this.status.set(s)).catch(() => this.status.set(null));
  }
}
