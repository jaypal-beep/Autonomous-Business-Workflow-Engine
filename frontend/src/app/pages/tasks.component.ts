import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDate, listTasks, roleLabel, type TaskItem } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { IconComponent } from '../shared/icon.component';
import { LoadingComponent, errorText } from '../shared/loading.component';
import { CountDirective, SpotlightDirective } from '../shared/motion';

/** Task inbox (FR-010): the user's own steps plus open steps for their teams. */
@Component({
  standalone: true,
  selector: 'ff-tasks',
  imports: [RouterLink, AlertComponent, IconComponent, LoadingComponent, CountDirective, SpotlightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .task { display: flex; align-items: center; gap: 16px; padding: 16px 18px; text-decoration: none; opacity: 0;
      animation: ff-up .6s var(--ease) forwards; animation-delay: calc(var(--i) * 60ms); }
    .task:hover { transform: translateX(6px); }
    .task .ic { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; flex: none; color: var(--saffron-2); background: rgba(255,154,60,.14); }
    .task.overdue .ic { color: var(--bad); background: var(--bad-bg); }
    .task .go { color: var(--dim); transition: transform .35s var(--spring), color .3s; }
    .task:hover .go { transform: translateX(4px); color: var(--saffron-2); }
    @media (max-width: 600px) {
      .task { flex-wrap: wrap; gap: 10px 14px; padding: 14px; }
      .task .grow { flex: 1 1 calc(100% - 100px); }
      .task .pill { margin-left: 58px; }
      .task .go { margin-left: auto; }
    }
    .meta { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--dim); margin-top: 3px; }
  `,
  template: `
    <div class="stack">
      <div class="page-head">
        <div class="reveal">
          <h1 class="h1"><span class="grad">My tasks</span></h1>
          <p class="sub">Steps waiting for you{{ teams() ? ' or your team (' + teams() + ')' : '' }}.</p>
        </div>
        @if (rows(); as rows) {
          <div class="row reveal" style="--i:1">
            <span class="pill pill-saffron"><span [ffCount]="rows.length">0</span> open</span>
            @if (overdue()) { <span class="pill pill-bad"><ff-icon name="clock" [size]="12" /><span [ffCount]="overdue()">0</span> overdue</span> }
          </div>
        }
      </div>
      @if (notice) { <ff-alert kind="success" title="Done">{{ notice }}</ff-alert> }
      @if (error()) { <ff-alert kind="error" title="Tasks couldn't be loaded">{{ error() }}</ff-alert> }
      @if (rows(); as rows) {
        <ul class="stack" style="--gap:10px">
          @for (t of rows; track t.id; let i = $index) {
            <li>
              <a class="card task" [class.overdue]="t.overdue" [routerLink]="['/tasks', t.id]" [style.--i]="i" ffSpotlight>
                <span class="ic"><ff-icon [name]="t.overdue ? 'clock' : 'tasks'" [size]="20" /></span>
                <div class="grow">
                  <b>{{ t.name }}</b>
                  <div class="meta"><span>{{ t.processName }}</span><span>{{ t.reference }}</span><span>{{ t.assignee ? 'For you' : 'For ' + role(t.role) }}</span></div>
                </div>
                @if (t.overdue) { <span class="pill pill-bad">Overdue · {{ date(t.dueAt) }}</span> }
                @else if (t.dueAt) { <span class="pill pill-neutral"><ff-icon name="calendar" [size]="12" />Due {{ date(t.dueAt) }}</span> }
                <ff-icon class="go" name="arrow" />
              </a>
            </li>
          } @empty {
            <li class="card empty"><div class="orb"><ff-icon name="tasks" [size]="26" /></div><b class="h2">Inbox zero</b>
              <p class="muted small">New work appears here when an application reaches one of your steps.</p>
              <a routerLink="/services" class="btn btn-ghost btn-sm">Apply for a service</a></li>
          }
        </ul>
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
  protected readonly overdue = computed(() => (this.rows() ?? []).filter((t) => t.overdue).length);
  protected readonly teams = () => (this.session.me()?.groups ?? []).filter((g) => g !== 'APPLICANT').map(roleLabel).join(', ');

  constructor() {
    listTasks().then((t) => this.rows.set(t)).catch((e) => this.error.set(errorText(e)));
  }
}
