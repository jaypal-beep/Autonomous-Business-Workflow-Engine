import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { claimTask, completeTask, fmtDateTime, getApplication, getTask, myApplications, roleLabel,
  type ApplicationDetail, type FormField, type TaskDetail } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { BreadcrumbComponent } from '../shared/breadcrumb.component';
import { IconComponent } from '../shared/icon.component';
import { BusyComponent, LoadingComponent, errorText } from '../shared/loading.component';
import { roleColor, timeLeft } from '../shared/runtime';
import { fieldType, formatProblem } from '../shared/field-types';

/** One task: what the application says so far, and the form this step needs (generated from the workflow). */
@Component({
  standalone: true,
  selector: 'ff-task',
  imports: [AlertComponent, BreadcrumbComponent, IconComponent, BusyComponent, LoadingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .hd { display: flex; align-items: center; gap: 16px; }
    .hd-ic { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; flex: none; color: #fff; background: var(--c); }
    .hd h1 { margin: 0; }
    .sub { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; font-size: 13px; color: var(--muted); }
    .ref { font: 500 12px ui-monospace, SFMono-Regular, Menlo, monospace; padding: 3px 8px; border-radius: 8px; background: var(--panel-2); border: 1px solid var(--line); color: var(--text); }
    .tag { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 99px; font-size: 12.5px; font-weight: 600; border: 1px solid var(--line); background: var(--panel); }
    .tag i { width: 8px; height: 8px; border-radius: 3px; background: var(--c); }
    .tag.bad { color: var(--bad); background: var(--bad-bg); border-color: transparent; }
    .tag.warn { color: #c2600f; background: #fff3e8; border-color: #ffd2ad; }
    :host-context(html[data-theme=dark]) .tag.warn { background: rgba(240,138,36,.14); border-color: rgba(240,138,36,.3); color: #ffb26b; }
    .layout { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 20px; align-items: start; }
    .layout.single { grid-template-columns: minmax(0, 760px); }
    @media (max-width: 1000px) { .layout { grid-template-columns: minmax(0, 1fr); } }
    .so h2, .fm h2 { display: flex; align-items: center; gap: 10px; font: 600 15px var(--f-display); margin: 0 0 14px; }
    .so h2 ff-icon { color: var(--dim); }
    dl { display: flex; flex-direction: column; margin: 0; }
    dl div { display: flex; justify-content: space-between; gap: 12px; padding: 11px 0; font-size: 13.5px; }
    dl div + div { border-top: 1px dashed var(--line); }
    dt { color: var(--muted); } dd { margin: 0; font-weight: 600; text-align: right; }
    .fm { padding: 0; border-radius: 24px; overflow: hidden; }
    .fm .bd { padding: 22px 24px; display: flex; flex-direction: column; gap: 20px; }
    fieldset { border: 0; padding: 0; margin: 0; }
    legend, .field > label, .tick-l { font-weight: 600; font-size: 14px; margin-bottom: 10px; display: block; }
    .input.area { height: auto; min-height: 96px; padding-top: 10px; padding-bottom: 10px; resize: vertical; line-height: 1.5; }
    .field > label.tick { display: inline-flex; margin: 0; font-weight: 500; font-size: 14px; }
    .tick { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 16px; border: 1px solid var(--line-2); border-radius: 12px; cursor: pointer; font-size: 14px; font-weight: 500; }
    .tick input[type=checkbox] { appearance: auto; -webkit-appearance: checkbox; width: 20px; height: 20px; min-height: 0; padding: 0; border: 0; flex: none; accent-color: var(--ok); cursor: pointer; margin: 0; }
    .tick + .err { display: block; margin-top: 8px; }
    .tick:has(input:checked) { border-color: var(--ok); background: var(--ok-bg, color-mix(in srgb, var(--ok) 10%, transparent)); }
    .lbl-gu { color: var(--muted); font-weight: 500; }
    .opt { font-weight: 400; color: var(--dim); }
    .outs { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .out { display: flex; align-items: center; gap: 12px; padding: 16px; border-radius: 16px; border: 1.5px solid var(--line-2); background: var(--panel);
      cursor: pointer; font: 600 15px var(--f-display); color: var(--text); text-align: left; transition: border-color .2s, background-color .2s; }
    .out:hover { border-color: var(--text); }
    .out .oi { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; background: var(--panel-2); color: var(--muted); flex: none; transition: all .25s var(--spring); }
    .out.yes[aria-pressed="true"] { border-color: var(--ok); background: var(--ok-bg); }
    .out.yes[aria-pressed="true"] .oi { background: var(--ok); color: #fff; }
    .out.no[aria-pressed="true"] { border-color: #f08a24; background: color-mix(in srgb, #f08a24 10%, var(--panel)); }
    .out.no[aria-pressed="true"] .oi { background: #f08a24; color: #fff; }
    .out[disabled] { opacity: .6; cursor: not-allowed; }
    .ft { display: flex; align-items: center; gap: 12px; padding: 14px 24px; border-top: 1px solid var(--line); background: var(--panel-2); }
    .ft .btn { margin-left: auto; }
    .ft .ask { font-weight: 600; font-size: 13.5px; }
    .ft .ask + .btn { margin-left: auto; }
    .ft .btn + .btn { margin-left: 0; }
    .claim { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 16px; background: var(--panel-2); border: 1px solid var(--line); flex-wrap: wrap; }
    .claim b { flex: 1; min-width: 160px; font-size: 14px; }
    .side { display: flex; flex-direction: column; gap: 20px; }
    .prog { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    .prog li { position: relative; display: flex; gap: 12px; padding-bottom: 16px; font-size: 13.5px; color: var(--dim); }
    .prog li:last-child { padding-bottom: 0; }
    .prog li:not(:last-child)::before { content: ''; position: absolute; left: 13px; top: 28px; bottom: 2px; width: 2px; background: var(--line-2); }
    .prog li.done:not(:last-child)::before { background: var(--ok); }
    .prog .d { width: 28px; height: 28px; border-radius: 50%; flex: none; display: grid; place-items: center; font: 700 12px var(--f-display);
      background: var(--panel); border: 2px solid var(--line-2); color: var(--dim); position: relative; z-index: 1; }
    .prog li.done { color: var(--text); }
    .prog li.done .d { background: var(--ok); border-color: var(--ok); color: #fff; }
    .prog li.now { color: var(--text); font-weight: 600; }
    .prog li.now .d { border-color: #f08a24; color: #f08a24; }
    .prog small { display: block; font-size: 12px; color: var(--muted); font-weight: 400; margin-top: 2px; }
    @media (max-width: 560px) { .outs { grid-template-columns: 1fr; } .hd-ic { display: none; } }
  `,
  template: `
    <div class="stack" style="--gap:20px">
      <div class="reveal"><ff-breadcrumb [items]="[{ label: 'My tasks', link: '/tasks' }, { label: detail()?.task?.name ?? 'Task' }]" /></div>
      @if (loadError()) {
        <ff-alert kind="error" title="This task couldn't be opened">{{ loadError() }}</ff-alert>
      } @else { @if (detail(); as d) {
        <div class="hd reveal" style="--i:1" [style.--c]="color()">
          <span class="hd-ic"><ff-icon name="tasks" [size]="22" /></span>
          <div style="min-width:0">
            <h1 class="h1">{{ d.task.name }}</h1>
            <div class="sub">
              <span class="ref">{{ d.task.reference }}</span><span>{{ d.task.processName }}</span>
              <span class="tag"><i></i>{{ d.task.assignee ? 'You' : role(d.task.role) + ' team' }}</span>
              @if (left(); as l) { @if (l.tone !== 'none') { <span class="tag" [class.bad]="l.tone === 'bad'" [class.warn]="l.tone === 'warn'"><ff-icon name="clock" [size]="12" />{{ l.text }}</span> } }
            </div>
          </div>
        </div>

        <div class="layout" [class.single]="!d.application.length && !track()">
          @if (d.application.length || track()) {
            <div class="side">
              @if (d.application.length) {
                <section class="card card-pad so reveal" style="--i:2" aria-labelledby="app-data">
                  <h2 id="app-data"><ff-icon name="lock" [size]="15" />Application so far</h2>
                  <dl>@for (a of d.application; track a.key) { <div><dt>{{ a.label }}</dt><dd>{{ show(a.value) }}</dd></div> }</dl>
                </section>
              }
              @if (track(); as t) {
                <section class="card card-pad so reveal" style="--i:3" aria-labelledby="prog-h">
                  <h2 id="prog-h"><ff-icon name="steps" [size]="15" />Progress</h2>
                  <ol class="prog" [attr.aria-label]="'Progress of ' + t.reference">
                    @for (st of t.steps; track st.id; let i = $index) {
                      <li [class.done]="st.status === 'done'" [class.now]="st.status === 'now'" [attr.aria-current]="st.status === 'now' ? 'step' : null">
                        <span class="d">@if (st.status === 'done') { <ff-icon name="check" [size]="14" /> } @else { {{ i + 1 }} }</span>
                        <div>{{ st.name }}
                          @if (st.status === 'done' && st.by) { <small>{{ st.by }}@if (st.at) { · {{ when(st.at) }} }</small> }
                          @else if (st.role) { <small>{{ role(st.role) }}</small> }
                        </div>
                      </li>
                    }
                  </ol>
                </section>
              }
            </div>
          }

          <form class="card fm reveal" style="--i:3" (submit)="submit($event, d)" novalidate aria-labelledby="form-title">
            <div class="bd">
              <h2 id="form-title" style="margin:0">{{ heading() }}</h2>
              @if (!d.task.assignee) {
                <div class="claim">
                  <b>{{ role(d.task.role) }} team task</b>
                  <button type="button" class="btn btn-primary btn-sm" [disabled]="claiming()" (click)="claim(d)">{{ claiming() ? 'Claiming…' : 'Claim to start' }}</button>
                </div>
              }
              @if (error()) { <ff-alert kind="error" title="Not completed">{{ error() }}</ff-alert> }
              @if (missing().length) { <ff-alert kind="error" title="Some answers are missing">Fill in: {{ missing().join('; ') }}</ff-alert> }
              @else if (tried() && badFormat().length) { <ff-alert kind="error" title="Check these answers">{{ badFormat().join('; ') }}</ff-alert> }
              @for (f of d.fields; track f.key) {
                @if (f.type === 'boolean') {
                  <fieldset>
                    <legend>{{ f.label_en }}@if (!f.required) { <span class="opt"> (optional)</span> }@if (f.label_gu) { <span class="lbl-gu" lang="gu"> · {{ f.label_gu }}</span> }</legend>
                    <div class="outs">
                      <button type="button" class="out yes" [attr.id]="'f-' + f.key" [attr.aria-pressed]="values()[f.key] === true" (click)="set(f.key, true)" [disabled]="busy() || !d.task.assignee">
                        <span class="oi"><ff-icon name="check" [size]="17" /></span>Yes</button>
                      <button type="button" class="out no" [attr.aria-pressed]="values()[f.key] === false" (click)="set(f.key, false)" [disabled]="busy() || !d.task.assignee">
                        <span class="oi"><ff-icon name="undo" [size]="17" /></span>No</button>
                    </div>
                    @if (isMissing(f)) { <span class="err">This answer is required.</span> }
                  </fieldset>
                } @else if (f.type === 'checkbox') {
                  <div class="field">
                    <span class="tick-l">{{ f.label_en }}@if (!f.required) { <span class="opt"> (optional)</span> }@if (f.label_gu) { <span class="lbl-gu" lang="gu"> · {{ f.label_gu }}</span> }</span>
                    <label class="tick">
                      <input type="checkbox" [id]="'f-' + f.key" [checked]="values()[f.key] === 'Confirmed'" [attr.aria-invalid]="isMissing(f) ? true : null"
                        [attr.aria-describedby]="'h-' + f.key" (change)="set(f.key, $any($event.target).checked ? 'Confirmed' : null)" [disabled]="busy() || !d.task.assignee" />
                      <span>I confirm</span>
                    </label>
                    @if (isMissing(f)) { <span [id]="'h-' + f.key" class="err">Tick to confirm.</span> }
                  </div>
                } @else {
                  <div class="field">
                    <label [for]="'f-' + f.key">{{ f.label_en }}@if (!f.required) { <span class="opt"> (optional)</span> }@if (f.label_gu) { <span class="lbl-gu" lang="gu"> · {{ f.label_gu }}</span> }</label>
                    @if (f.type === 'textarea') {
                      <textarea class="input area" [id]="'f-' + f.key" rows="4" maxlength="2000" [value]="values()[f.key] ?? ''" [attr.aria-describedby]="'h-' + f.key"
                        [attr.aria-invalid]="isMissing(f) || problem(f) ? true : null" (input)="set(f.key, $any($event.target).value)" [disabled]="busy() || !d.task.assignee"></textarea>
                    } @else {
                      <input class="input" [id]="'f-' + f.key" [type]="inputType(f)" [value]="values()[f.key] ?? ''" [attr.placeholder]="placeholder(f)"
                        [attr.inputmode]="inputMode(f)" [attr.maxlength]="f.type === 'phone' ? 14 : f.type === 'pincode' ? 6 : 2000" [attr.autocomplete]="autocomplete(f)"
                        [attr.aria-describedby]="'h-' + f.key" [attr.aria-invalid]="isMissing(f) || problem(f) ? true : null"
                        (input)="set(f.key, $any($event.target).value)" (blur)="touch(f.key)" [disabled]="busy() || !d.task.assignee" />
                    }
                    @if (isMissing(f)) { <span [id]="'h-' + f.key" class="err">This answer is required.</span> }
                    @else if (problem(f)) { <span [id]="'h-' + f.key" class="err">{{ problem(f) }}</span> }
                    @else if (f.type === 'file') { <span [id]="'h-' + f.key" class="help">Document number or reference.</span> }
                  </div>
                }
              }
            </div>
            @if (d.task.assignee) {
              <div class="ft">
                @if (busy()) { <ff-busy text="Saving…" /> }
                @else if (confirming()) {
                  <span class="ask" role="status">Complete {{ d.task.reference }}?</span>
                  <button type="button" class="btn btn-ghost" (click)="confirming.set(false)">Back</button>
                  <button type="submit" class="btn btn-primary"><ff-icon name="check" />Yes, complete</button>
                } @else {
                  <button type="submit" class="btn btn-primary"><ff-icon name="check" />Complete task</button>
                }
              </div>
            }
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
  protected readonly tried = signal(false);
  protected readonly confirming = signal(false);
  protected readonly claiming = signal(false);
  protected readonly track = signal<ApplicationDetail | null>(null);
  protected readonly when = fmtDateTime;
  protected readonly heading = computed(() => {
    const d = this.detail();
    if (!d?.fields.length) return 'Complete this step';
    if (d.task.role === 'APPLICANT') return 'Your application';
    return d.fields.every((f) => f.type === 'boolean') ? 'Your decision' : 'Your answers';
  });
  protected readonly missing = computed(() =>
    this.tried() ? (this.detail()?.fields ?? []).filter((f) => this.empty(f)).map((f) => f.label_en) : []);
  /** Answers in the wrong format (email, mobile, PIN code, number). */
  protected readonly badFormat = computed(() =>
    (this.detail()?.fields ?? []).filter((f) => formatProblem(f.type, this.values()[f.key])).map((f) => f.label_en));
  private readonly touched = signal<Set<string>>(new Set());
  protected readonly yesNo = [{ label: 'Yes', value: true }, { label: 'No', value: false }];
  protected readonly role = roleLabel;
  protected readonly color = computed(() => roleColor(this.detail()?.task.role));
  protected readonly left = computed(() => { const t = this.detail()?.task; return t ? timeLeft(t.dueAt, t.createdAt) : null; });

  constructor() {
    getTask(this.id).then((d) => { this.detail.set(d); void this.loadTrack(d); }).catch((e) => this.loadError.set(errorText(e)));
  }

  /** The instance tracker (S-07). Uses the task's application id; an applicant's own task is matched by reference. */
  private async loadTrack(d: TaskDetail) {
    try {
      let id = d.task.applicationId;
      if (!id && d.task.role === 'APPLICANT') id = (await myApplications()).find((a) => a.reference === d.task.reference)?.id;
      if (id) this.track.set(await getApplication(id));
    } catch { /* the tracker is extra: the task still works without it */ }
  }

  protected async claim(d: TaskDetail) {
    this.claiming.set(true);
    this.error.set(null);
    try {
      const t = await claimTask(d.task.id);
      this.detail.set({ ...d, task: { ...d.task, ...t } });
      this.session.refreshCounts();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.claiming.set(false);
    }
  }

  protected set(key: string, value: unknown) { this.values.update((v) => ({ ...v, [key]: value })); this.confirming.set(false); }

  private empty(f: FormField) {
    const v = this.values()[f.key];
    return f.required && (v === undefined || v === null || (typeof v === 'string' && !v.trim()));
  }

  protected isMissing(f: FormField) { return this.tried() && this.empty(f); }
  protected inputType(f: FormField) {
    return f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text';
  }
  protected inputMode(f: FormField) {
    return f.type === 'number' ? 'decimal' : f.type === 'phone' ? 'tel' : f.type === 'pincode' ? 'numeric' : f.type === 'email' ? 'email' : null;
  }
  protected autocomplete(f: FormField) { return f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel-national' : f.type === 'pincode' ? 'postal-code' : null; }
  protected placeholder(f: FormField) { return ['email', 'phone', 'pincode'].includes(f.type ?? '') ? fieldType(f.type).hint : null; }
  protected touch(key: string) { this.touched.update((s) => new Set(s).add(key)); }
  /** A format problem, shown once the officer leaves the field or tries to complete. */
  protected problem(f: FormField) {
    return this.tried() || this.touched().has(f.key) ? formatProblem(f.type, this.values()[f.key]) : null;
  }

  protected show(v: unknown) { return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v == null ? '-' : String(v); }

  protected async submit(e: Event, d: TaskDetail) {
    e.preventDefault();
    this.tried.set(true);
    const firstBad = d.fields.find((f) => this.empty(f) || formatProblem(f.type, this.values()[f.key]));
    if (this.missing().length || firstBad) {
      const first = firstBad;
      if (first) (document.getElementById('f-' + first.key) ?? document.querySelector<HTMLElement>(`input[name="${first.key}"]`))?.focus();
      return;
    }
    if (!this.confirming()) { this.confirming.set(true); return; }
    this.confirming.set(false);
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
