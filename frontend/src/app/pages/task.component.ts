import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { completeTask, fmtDate, getTask, roleLabel, type FormField, type TaskDetail } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { BreadcrumbComponent } from '../shared/breadcrumb.component';
import { IconComponent } from '../shared/icon.component';
import { BusyComponent, LoadingComponent, errorText } from '../shared/loading.component';
import { MagneticDirective, SpotlightDirective } from '../shared/motion';

/** One task: what the application says so far, and the form this step needs (generated from the workflow). */
@Component({
  standalone: true,
  selector: 'ff-task',
  imports: [AlertComponent, BreadcrumbComponent, IconComponent, BusyComponent, LoadingComponent, MagneticDirective, SpotlightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .layout { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 20px; align-items: start; }
    .layout.single { grid-template-columns: minmax(0, 720px); }
    @media (max-width: 1000px) { .layout { grid-template-columns: minmax(0, 1fr); } }
    dl { display: flex; flex-direction: column; gap: 8px; }
    dl div { padding: 10px 12px; border-radius: 12px; background: var(--panel-2); }
    dt { font-size: 11.5px; color: var(--dim); } dd { margin: 0; font-weight: 600; }
    fieldset { border: 0; padding: 0; }
    .lbl-gu { color: var(--saffron-2); font-weight: 500; }
  `,
  template: `
    <div class="stack">
      <div class="reveal"><ff-breadcrumb [items]="[{ label: 'My tasks', link: '/tasks' }, { label: detail()?.task?.name ?? 'Task' }]" /></div>
      @if (loadError()) {
        <ff-alert kind="error" title="This task couldn't be opened">{{ loadError() }}</ff-alert>
      } @else { @if (detail(); as d) {
        <div class="reveal" style="--i:1">
          <h1 class="h1"><span class="grad">{{ d.task.name }}</span></h1>
          <div class="sub">
            <span class="chip">{{ d.task.reference }}</span><span>{{ d.task.processName }}</span>
            <span class="pill pill-violet"><ff-icon name="user" [size]="12" />{{ d.task.assignee ? 'For you' : 'For ' + role(d.task.role) }}</span>
            @if (d.task.overdue) { <span class="pill pill-bad"><ff-icon name="clock" [size]="12" />Overdue since {{ date(d.task.dueAt) }}</span> }
            @else if (d.task.dueAt) { <span class="pill pill-neutral"><ff-icon name="calendar" [size]="12" />Due {{ date(d.task.dueAt) }}</span> }
          </div>
        </div>

        <div class="layout" [class.single]="!d.application.length">
          @if (d.application.length) {
            <section class="card card-pad stack reveal" style="--i:2;--gap:12px" aria-labelledby="app-data" ffSpotlight>
              <h2 id="app-data" class="h3">Application so far</h2>
              <dl>@for (a of d.application; track a.key) { <div><dt>{{ a.label }}</dt><dd>{{ show(a.value) }}</dd></div> }</dl>
            </section>
          }

          <form class="card card-pad stack reveal" style="--i:3;--gap:18px" (submit)="submit($event, d)" novalidate aria-labelledby="form-title" ffSpotlight>
            <h2 id="form-title" class="h2">{{ d.fields.length ? 'Fill in and complete' : 'Complete this step' }}</h2>
            @if (error()) { <ff-alert kind="error" title="Not completed">{{ error() }}</ff-alert> }
            @if (missing().length) { <ff-alert kind="error" title="Some answers are missing">Fill in: {{ missing().join('; ') }}</ff-alert> }
            @for (f of d.fields; track f.key) {
              @if (f.type === 'boolean') {
                <fieldset class="field">
                  <legend>{{ f.label_en }}{{ f.required ? '' : ' (optional)' }}@if (f.label_gu) { <span class="lbl-gu" lang="gu"> · {{ f.label_gu }}</span> }</legend>
                  <div class="row" style="margin-top:4px">
                    @for (opt of yesNo; track opt.label) {
                      <label class="choice"><input type="radio" [name]="f.key" [checked]="values()[f.key] === opt.value" (change)="set(f.key, opt.value)" [disabled]="busy()" />{{ opt.label }}</label>
                    }
                  </div>
                  @if (isMissing(f)) { <span class="err">This answer is required.</span> }
                </fieldset>
              } @else {
                <div class="field">
                  <label [for]="'f-' + f.key">{{ f.label_en }}{{ f.required ? '' : ' (optional)' }}@if (f.label_gu) { <span class="lbl-gu" lang="gu"> · {{ f.label_gu }}</span> }</label>
                  <input class="input" [id]="'f-' + f.key" [type]="inputType(f)" [value]="values()[f.key] ?? ''"
                    [attr.inputmode]="f.type === 'number' ? 'decimal' : null" [attr.aria-describedby]="'h-' + f.key"
                    [attr.aria-invalid]="isMissing(f) ? true : null" (input)="set(f.key, $any($event.target).value)" [disabled]="busy()" />
                  <span [id]="'h-' + f.key" [class]="isMissing(f) ? 'err' : 'help'">{{ isMissing(f) ? 'This answer is required.' : help(f) }}</span>
                </div>
              }
            }
            <div class="row">
              <button type="submit" class="btn btn-primary" ffMagnetic [disabled]="busy()"><ff-icon name="check" />Complete task</button>
              @if (busy()) { <ff-busy text="Saving…" /> }
            </div>
          </form>
        </div>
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
      const first = d.fields.find((f) => this.empty(f));
      if (first) (document.getElementById('f-' + first.key) ?? document.querySelector<HTMLElement>(`input[name="${first.key}"]`))?.focus();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await completeTask(d.task.id, this.values());
      this.session.show({ title: `${d.task.name} done`, text: `${d.task.reference} has moved to its next step.` });
      await this.router.navigateByUrl('/tasks');
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}
