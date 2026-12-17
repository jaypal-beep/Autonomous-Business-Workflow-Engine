import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { completeTask, fmtDate, getTask, roleLabel, type FormField, type TaskDetail } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { BreadcrumbComponent } from '../shared/breadcrumb.component';
import { BusyComponent, LoadingComponent, errorText } from '../shared/loading.component';

/** One task: what the application says so far, and the form this step needs (generated from the workflow). */
@Component({
  standalone: true,
  selector: 'ff-task',
  imports: [AlertComponent, BreadcrumbComponent, BusyComponent, LoadingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <ff-breadcrumb [items]="[{ label: 'My tasks', link: '/tasks' }, { label: detail()?.task?.name ?? 'Task' }]" />
      @if (loadError()) {
        <ff-alert kind="error" title="This task couldn't be opened">{{ loadError() }}</ff-alert>
      } @else { @if (detail(); as d) {
        <div>
          <h1 class="ux4g-heading-l-strong">{{ d.task.name }}</h1>
          <p class="ux4g-body-m-default ux4g-text-neutral-secondary">
            {{ d.task.processName }} · application {{ d.task.reference }} · {{ d.task.assignee ? 'for you' : 'for ' + role(d.task.role) }}{{ d.task.dueAt ? ' · due ' + date(d.task.dueAt) : '' }}
          </p>
        </div>
        @if (d.task.overdue) { <ff-alert kind="warning" title="This task is overdue">It was due on {{ date(d.task.dueAt) }}.</ff-alert> }

        @if (d.application.length) {
          <section class="ux4g-card ux4g-card-outline" aria-labelledby="app-data">
            <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
              <h2 id="app-data" class="ux4g-heading-s-strong">Application so far</h2>
              <div class="ux4g-table-responsive ux4g-table-rounded">
                <table class="ux4g-table ux4g-table-m">
                  <tbody>
                    @for (a of d.application; track a.key) { <tr><th scope="row">{{ a.label }}</th><td>{{ show(a.value) }}</td></tr> }
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        }

        <form class="ux4g-card ux4g-card-outline" (submit)="submit($event, d)" novalidate aria-labelledby="form-title">
          <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
            <h2 id="form-title" class="ux4g-heading-s-strong">{{ d.fields.length ? 'Fill in and complete' : 'Complete this step' }}</h2>
            @if (error()) { <ff-alert kind="error" title="Not completed">{{ error() }}</ff-alert> }
            @if (missing().length) {
              <ff-alert kind="error" title="Some answers are missing">Fill in: {{ missing().join('; ') }}</ff-alert>
            }
            @for (f of d.fields; track f.key) {
              @if (f.type === 'boolean') {
                <fieldset class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-xs">
                  <legend class="ux4g-label-m-default">{{ f.label_en }}{{ f.required ? '' : ' (optional)' }}@if (f.label_gu) { · <span lang="gu">{{ f.label_gu }}</span> }</legend>
                  <div class="ux4g-d-flex ux4g-gap-x-l">
                    @for (opt of yesNo; track opt.label) {
                      <label class="ux4g-radio ux4g-radio-m">
                        <input type="radio" class="ux4g-radio-input" [name]="f.key" [checked]="values()[f.key] === opt.value"
                          (change)="set(f.key, opt.value)" [disabled]="busy()" />
                        <span class="ux4g-radio-control"><span class="ux4g-radiomark"></span></span>
                        <span class="ux4g-radio-content">{{ opt.label }}</span>
                      </label>
                    }
                  </div>
                </fieldset>
              } @else {
                <div class="ux4g-input-container ux4g-input-m" [class.ux4g-input-error]="isMissing(f)" [class.ux4g-input-default]="!isMissing(f)">
                  <label class="ux4g-label-m-default" [for]="'f-' + f.key">{{ f.label_en }}{{ f.required ? '' : ' (optional)' }}@if (f.label_gu) { · <span lang="gu">{{ f.label_gu }}</span> }</label>
                  <div class="ux4g-input">
                    <input class="ux4g-input-input" [id]="'f-' + f.key" [type]="inputType(f)" [value]="values()[f.key] ?? ''"
                      [attr.inputmode]="f.type === 'number' ? 'decimal' : null" [attr.aria-describedby]="'h-' + f.key"
                      [attr.aria-invalid]="isMissing(f) ? true : null" (input)="set(f.key, $any($event.target).value)" [disabled]="busy()" />
                  </div>
                  <div class="ux4g-input-helper" [id]="'h-' + f.key">
                    <span class="ux4g-icon-outlined" aria-hidden="true">{{ isMissing(f) ? 'error' : 'info' }}</span>
                    <span class="ux4g-input-helper-text">{{ isMissing(f) ? 'This answer is required.' : help(f) }}</span>
                  </div>
                </div>
              }
            }
            <div class="ux4g-d-flex ux4g-ai-center ux4g-gap-x-m">
              <button type="submit" class="ux4g-btn ux4g-btn-primary ux4g-btn-m" [disabled]="busy()">
                <span class="ux4g-icon-outlined" aria-hidden="true">task_alt</span>Complete task
              </button>
              @if (busy()) { <ff-busy text="Saving…" /> }
            </div>
          </div>
        </form>
      } @else {
        <ff-loading label="Loading task" />
      } }
    </div>
  `,
})
export class TaskComponent {
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  protected readonly detail = signal<TaskDetail | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly values = signal<Record<string, unknown>>({});
  private readonly tried = signal(false);
  protected readonly missing = computed(() =>
    this.tried() ? (this.detail()?.fields ?? []).filter((f) => this.empty(f)).map((f) => f.label_en) : []);
  protected readonly yesNo = [{ label: 'Yes', value: true }, { label: 'No', value: false }];
  protected readonly date = fmtDate;
  protected readonly role = roleLabel;

  constructor() {
    getTask(this.id).then((d) => this.detail.set(d)).catch((e) => this.loadError.set(errorText(e)));
  }

  protected set(key: string, value: unknown) { this.values.update((v) => ({ ...v, [key]: value })); }

  private empty(f: FormField) {
    const v = this.values()[f.key];
    return f.required && (v === undefined || v === null || (typeof v === 'string' && !v.trim()));
  }

  protected isMissing(f: FormField) { return this.tried() && this.empty(f); }

  protected inputType(f: FormField) { return f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'; }

  protected help(f: FormField) {
    if (f.type === 'file') return 'Enter the document number or reference. File upload is not part of this demo.';
    if (f.type === 'number') return 'Numbers only.';
    if (f.type === 'date') return 'Pick a date.';
    return f.required ? 'Required.' : 'Leave empty if it does not apply.';
  }

  protected show(v: unknown) { return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v == null ? '-' : String(v); }

  protected async submit(e: Event, d: TaskDetail) {
    e.preventDefault();
    this.tried.set(true);
    if (this.missing().length) {
      // Move focus to the first unanswered question.
      const first = d.fields.find((f) => this.empty(f));
      if (first) (document.getElementById('f-' + first.key) ?? document.querySelector<HTMLElement>(`input[name="${first.key}"]`))?.focus();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await completeTask(d.task.id, this.values());
      this.session.notice.set(`"${d.task.name}" for ${d.task.reference} is done. The application has moved to its next step.`);
      await this.router.navigateByUrl('/tasks');
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}
