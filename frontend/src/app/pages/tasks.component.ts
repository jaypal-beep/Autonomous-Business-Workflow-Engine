import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDate, listTasks, roleLabel, type TaskItem } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { TagComponent } from '../shared/tags.component';

/** Task inbox (FR-010): the user's own steps plus open steps for their teams, newest first. */
@Component({
  standalone: true,
  selector: 'ff-tasks',
  imports: [RouterLink, AlertComponent, LoadingComponent, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <div>
        <h1 class="ux4g-heading-l-strong">My tasks</h1>
        <p class="ux4g-body-m-default ux4g-text-neutral-secondary">
          Steps waiting for you{{ teams() ? ' or your team (' + teams() + ')' : '' }}. Overdue tasks are marked.
        </p>
      </div>
      @if (notice) { <ff-alert kind="success" title="Done">{{ notice }}</ff-alert> }
      @if (error()) { <ff-alert kind="error" title="Tasks couldn't be loaded">{{ error() }}</ff-alert> }
      @if (rows(); as rows) {
        @if (rows.length === 0) {
          <div class="ux4g-empty-state">
            <span class="ux4g-icon-outlined ux4g-empty-state-icon ux4g-text-primary" aria-hidden="true">inbox</span>
            <div class="ux4g-empty-state-content">
              <h2 class="ux4g-title-l-strong">No tasks right now</h2>
              <p class="ux4g-body-m-default">New work appears here when an application reaches one of your steps.</p>
            </div>
            <a routerLink="/services" class="ux4g-btn ux4g-btn-outline-primary ux4g-btn-m">Apply for a service</a>
          </div>
        } @else {
          <div class="ux4g-table-responsive ux4g-table-rounded">
            <table class="ux4g-table ux4g-table-m">
              <caption class="ux4g-sr-only">Open tasks</caption>
              <thead><tr><th>Task</th><th>Application</th><th>Service</th><th>For</th><th>Due</th></tr></thead>
              <tbody>
                @for (t of rows; track t.id) {
                  <tr>
                    <td><a class="ux4g-text-link-m" [routerLink]="['/tasks', t.id]">{{ t.name }}</a></td>
                    <td>{{ t.reference }}</td>
                    <td>{{ t.processName }}</td>
                    <td>{{ t.assignee ? 'You' : role(t.role) }}</td>
                    <td>
                      @if (t.overdue) {
                        <ff-tag look="ux4g-tag-filled-error" icon="schedule">Overdue · {{ date(t.dueAt) }}</ff-tag>
                      } @else {
                        {{ date(t.dueAt) }}
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      } @else if (!error()) {
        <ff-loading label="Loading tasks" />
      }
    </div>
  `,
})
export class TasksComponent {
  private readonly session = inject(Session);
  protected readonly rows = signal<TaskItem[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = this.session.takeNotice();
  protected readonly date = fmtDate;
  protected readonly role = roleLabel;
  protected readonly teams = () => (this.session.me()?.groups ?? []).filter((g) => g !== 'APPLICANT').map(roleLabel).join(', ');

  constructor() {
    listTasks().then((t) => this.rows.set(t)).catch((e) => this.error.set(errorText(e)));
  }
}
