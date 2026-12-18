import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { roleLabel, saveModel, type FormField, type Step, type VersionView } from '../../core/api';
import { errorText } from '../../shared/loading.component';
import { NgTemplateOutlet } from '@angular/common';
import { IconComponent } from '../../shared/icon.component';
import { roleColor } from '../../shared/runtime';
import { fieldType, typeGroups } from '../../shared/field-types';

type Model = VersionView['model'];
type Added = { field: FormField; rule: string };
type TaskForm = { step: Step; own: FormField[]; added: Added[]; earlier: { label: string; from: string }[] };

/** Variables a condition reads, with the type of value it compares to (mirrors the API's Conditions.Parse). */
function vars(cond: string | null | undefined): { name: string; type: string }[] {
  const out: { name: string; type: string }[] = [];
  for (const m of (cond ?? '').matchAll(/([A-Za-z_][\w.]*)\s*(==|!=|>=|<=|>|<)\s*('[^']*'|"[^"]*"|[^\s&|)]+)/g)) {
    const v = m[3];
    out.push({ name: m[1], type: /^(true|false)$/i.test(v) ? 'boolean' : /^-?\d+(\.\d+)?$/.test(v) ? 'number' : 'text' });
  }
  return out;
}
const humanise = (k: string) => { const w = k.replace(/[_.]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };

/**
 * The form a task really shows at run time, as the API builds it (FormResolver): the step's own fields, plus any value
 * the next decision needs that no form collects. Also the data from earlier steps that the officer sees read-only.
 */
function taskForms(m: Model): TaskForm[] {
  const byId = new Map(m.steps.map((s) => [s.id, s]));
  const collected = new Set(m.steps.flatMap((s) => (s.form ?? []).map((f) => f.key)));
  const nextDecisions = (from: string, seen: Set<string>): Step[] => m.flows.filter((f) => f.source === from).flatMap((f) => {
    const d = byId.get(f.target);
    if (!d || d.type !== 'decision' || seen.has(d.id)) return [];
    seen.add(d.id);
    return [d, ...nextDecisions(d.id, seen)];
  });
  const addedFor = (id: string): Added[] => {
    const out: Added[] = [], done = new Set<string>();
    for (const d of nextDecisions(id, new Set())) {
      const out1 = m.flows.filter((f) => f.source === d.id).flatMap((f) => vars(f.condition));
      const count = new Set(out1.map((v) => v.name)).size;
      for (const v of out1) {
        if (collected.has(v.name) || done.has(v.name)) continue;
        done.add(v.name);
        out.push({ field: { key: v.name, label_en: count === 1 ? d.name_en : humanise(v.name), label_gu: count === 1 ? d.name_gu : null, type: v.type, required: true }, rule: d.name_en });
      }
    }
    return out;
  };
  const tasks = m.steps.filter((s) => s.type === 'userTask');
  const fieldsOf = new Map(tasks.map((t) => [t.id, [...(t.form ?? []), ...addedFor(t.id).map((a) => a.field)]]));
  // Forward routes only: a route back to an earlier step ("return to the applicant") is a loop, not "earlier".
  const back = new Set<string>(), state = new Map<string, 1 | 2>();
  const walk = (id: string) => {
    state.set(id, 1);
    for (const f of m.flows.filter((x) => x.source === id)) {
      if (state.get(f.target) === 1) back.add(f.source + '>' + f.target);
      else if (!state.has(f.target)) walk(f.target);
    }
    state.set(id, 2);
  };
  for (const st of m.steps.filter((x) => x.type === 'start')) walk(st.id);
  const forward = m.flows.filter((f) => !back.has(f.source + '>' + f.target));
  const before = (id: string) => {
    const seen = new Set<string>(), queue = [id];
    while (queue.length) {
      const at = queue.shift();
      for (const f of forward) if (f.target === at && !seen.has(f.source)) { seen.add(f.source); queue.push(f.source); }
    }
    seen.delete(id);
    return tasks.filter((t) => seen.has(t.id));
  };
  return tasks.map((step) => ({
    step, own: step.form ?? [], added: addedFor(step.id),
    earlier: before(step.id).flatMap((t) => (fieldsOf.get(t.id) ?? []).map((f) => ({ label: f.label_en, from: t.name_en }))),
  }));
}

/**
 * Read-only views of what the AI generated next to the map (SRS S-03 centre tabs):
 *  - forms: the form of every task (FR-002), drawn as the officer will see it;
 *  - rules: the rule behind every decision (FR-003), as "if … go to …" rows.
 */
@Component({
  standalone: true,
  selector: 'ff-model-views',
  imports: [IconComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .list { display: grid; gap: 14px; }
    .blk { border: 1px solid var(--line); border-radius: 18px; background: var(--panel); overflow: hidden; }
    .hd { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
    .ntile { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; flex: none; color: var(--c);
      background: color-mix(in srgb, var(--c) 12%, var(--panel)); font: 700 13px var(--f-display); }
    .hd b { display: block; font-weight: 600; }
    .hd .gu { font-size: 12.5px; color: var(--muted); }
    .who { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 99px; font-size: 12px; font-weight: 600;
      background: color-mix(in srgb, var(--c) 10%, var(--panel)); white-space: nowrap; }
    .who i { width: 8px; height: 8px; border-radius: 3px; background: var(--c); }
    .fields { padding: 16px; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px 16px; }
    .fields { align-items: start; }
    .f { display: flex; flex-direction: column; min-width: 0; }
    .lb { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; min-width: 0; }
    .lb .en { font-size: 13px; font-weight: 600; line-height: 1.35; }
    .lb .req { color: var(--bad); margin-left: 3px; }
    .lb .gu { font-size: 12px; color: var(--muted); line-height: 1.4; min-height: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .fake { height: 40px; border-radius: 11px; border: 1px solid var(--line-2); background: var(--panel-2); display: flex; align-items: center; gap: 8px;
      padding: 0 12px; color: var(--dim); font-size: 13px; }
    .fake.file { border-style: dashed; }
    .fake.tick { background: none; border: 0; padding: 0; color: var(--text); }
    .fake.tick .bx { width: 20px; height: 20px; border-radius: 6px; border: 1.5px solid var(--line-2); background: var(--panel); }
    .fake.bool { background: none; border: 0; padding: 0; gap: 8px; }
    .fake.bool span { height: 40px; min-width: 64px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); display: grid; place-items: center; font-weight: 600; color: var(--muted); }
    .none { padding: 16px; font-size: 13px; color: var(--muted); }
    .bar { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
    .bar .sum { font-size: 13px; color: var(--muted); }
    .bar .sum b { color: var(--text); }
    .bar .btn { margin-left: auto; }
    .cnt { font-size: 12px; font-weight: 600; color: var(--muted); white-space: nowrap; }
    .who + .cnt, .cnt:first-of-type { margin-left: 0; }
    .hd .grow { flex: 1; min-width: 0; }
    .earlier { padding: 12px 16px; border-bottom: 1px dashed var(--line); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: var(--muted); }
    .earlier ff-icon { color: var(--dim); }
    .earlier .pill { display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 8px; background: var(--panel-2); border: 1px solid var(--line); color: var(--text); font-size: 12px; }
    .tp { margin-left: auto; flex: none; height: 22px; padding: 0 8px; border-radius: 6px; display: inline-grid; place-items: center; font-size: 11px; font-weight: 600;
      color: var(--muted); background: var(--panel); border: 1px solid var(--line); }
    .f.auto .fake { border-color: color-mix(in srgb, #f08a24 40%, var(--line-2)); }
    .auto-n { display: inline-flex; align-items: center; gap: 5px; margin-top: 6px; font-size: 11.5px; color: #c2600f; }
    :host-context(html[data-theme=dark]) .auto-n { color: #ffb26b; }
    .ed { padding: 8px 16px 16px; display: flex; flex-direction: column; }
    .ed-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 140px 84px 100px; gap: 10px; align-items: center; padding: 8px 0; }
    .ed-row + .ed-row, .ed-note + .ed-row { border-top: 1px solid var(--line); }
    .ed-row .sel { padding: 0 8px; cursor: pointer; }
    .ed-row .sel:disabled { cursor: not-allowed; opacity: .7; }
    .acts { display: flex; justify-content: flex-end; gap: 2px; }
    .ib { width: 32px; height: 32px; border-radius: 9px; border: 0; background: none; color: var(--muted); display: grid; place-items: center; cursor: pointer; }
    .ib:hover:not(:disabled) { background: var(--panel-2); color: var(--text); }
    .ib:disabled { opacity: .35; cursor: default; }
    .ib.del:hover { background: var(--bad-bg); color: var(--bad); }
    .ib.lockd { color: var(--dim); cursor: help; }
    .ed-note { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: -2px 0 8px; padding: 8px 10px; border-radius: 10px; font-size: 12.5px;
      color: #8a4b00; background: color-mix(in srgb, #f08a24 10%, var(--panel)); }
    :host-context(html[data-theme=dark]) .ed-note { color: #ffb26b; }
    .lnk { border: 0; background: none; padding: 0; font: inherit; font-weight: 600; color: inherit; text-decoration: underline; cursor: pointer; }
    .ed-add { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 16px 16px; border-top: 1px dashed var(--line); }
    .ed { padding-bottom: 8px; }
    .seg { display: inline-flex; padding: 3px; border-radius: 10px; background: var(--panel-2); border: 1px solid var(--line); flex: none; }
    .seg button { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border: 0; border-radius: 7px; background: none;
      font: 600 12.5px var(--f-body); color: var(--muted); cursor: pointer; }
    .seg button[aria-pressed=true] { background: var(--panel); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
    .pv { background: var(--bg, var(--panel-2)); padding: 14px 16px 16px; }
    .pv-top { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 12px; }
    .pv-body { display: grid; grid-template-columns: minmax(220px, 300px) minmax(0, 1fr); gap: 14px; align-items: start; }
    .pv-body.solo { grid-template-columns: minmax(0, 1fr); }
    .pv-card { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); overflow: hidden; }
    .pv-h { display: flex; align-items: center; gap: 7px; padding: 14px 16px 6px; font: 600 14px var(--f-display); }
    .pv-so .pv-h ff-icon { color: var(--dim); }
    .pv-kv { display: flex; justify-content: space-between; gap: 12px; padding: 9px 16px; font-size: 12.5px; color: var(--muted); }
    .pv-kv + .pv-kv { border-top: 1px dashed var(--line); }
    .pv-kv b { color: var(--dim); font-weight: 600; }
    .pv-so { padding-bottom: 8px; }
    .pv-fields { display: grid; gap: 16px; padding: 10px 16px 18px; }
    .lb .en.untitled { color: var(--dim); font-style: italic; }
    .pv-foot { display: flex; justify-content: flex-end; padding: 12px 16px; border-top: 1px solid var(--line); background: var(--panel-2); }
    .pv-btn { display: inline-flex; align-items: center; gap: 7px; height: 38px; padding: 0 16px; border-radius: 99px; background: var(--ink); color: var(--ink-text); font-size: 13px; font-weight: 600; opacity: .9; }
    .ed-add .ai { margin-left: auto; }
    .ed-row.th { font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--dim); padding-bottom: 2px; }
    .ed-row .input { height: 38px; }
    .ed-row .t { font-size: 12.5px; color: var(--muted); }
    .ed-row .rq { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
    .ed-row .input.bad { border-color: var(--bad); }
    .savebar { position: sticky; bottom: 12px; z-index: 5; margin-top: 14px; display: flex; align-items: center; gap: 10px; padding: 10px 12px 10px 18px; border-radius: 16px;
      background: var(--ink); color: var(--ink-text); box-shadow: var(--shadow-l); }
    .savebar span { flex: 1; font-size: 13.5px; font-weight: 600; }
    .savebar .btn-ghost { color: var(--ink-text); border-color: rgba(255,255,255,.25); background: transparent; }
    .savebar .btn-light { background: var(--ink-text); color: var(--ink); border: 0; }
    .err { margin-bottom: 12px; padding: 10px 14px; border-radius: 12px; background: var(--bad-bg); color: var(--bad); font-size: 13px; }
    .rules { list-style: none; margin: 0; padding: 0 16px 6px; display: grid; grid-template-columns: 180px minmax(200px, 1fr) 220px; column-gap: 0; }
    .rules li { display: contents; }
    .rules li > * { align-self: stretch; display: flex; align-items: center; padding: 12px 16px 12px 0; border-top: 1px solid var(--line); }
    .rules li > :last-child { padding-right: 0; }
    .rules li.th > * { padding: 10px 0 8px; border-top: 0; font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--dim); }
    .lbl { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; line-height: 1.35; min-width: 0; }
    .lbl i { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--dim); }
    .lbl.yes i { background: var(--ok); } .lbl.no i { background: var(--bad); }
    .cond { max-width: 100%; font: 500 12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); background: var(--panel-2);
      border: 1px solid var(--line); border-radius: 8px; padding: 4px 10px; overflow-wrap: anywhere; }
    .rules li > .cond-c { min-width: 0; }
    .cond.dflt { font-family: var(--f-body); color: var(--muted); }
    .to { display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 500; line-height: 1.35; min-width: 0; }
    .to ff-icon { color: var(--dim); flex: none; }
    .to .dot { width: 8px; height: 8px; border-radius: 3px; flex: none; background: var(--c); }
    .empty-v { padding: 40px 16px; text-align: center; color: var(--muted); font-size: 14px; }
    @media (max-width: 720px) {
      .rules { grid-template-columns: 1fr; }
      .rules li.th { display: none; }
      .rules li { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px 0; border-top: 1px solid var(--line); }
      .rules li > * { padding: 0; border: 0; }
      .who { display: none; }
      .ed-row { grid-template-columns: 1fr 1fr; }
      .ed-add .ai { margin-left: 0; }
      .pv-body { grid-template-columns: 1fr; }
      .hd { flex-wrap: wrap; }
      .ed-row.th { display: none; }
    }
  `,
  template: `
    @if (mode() === 'forms') {
      @if (forms().length) {
        <div class="bar">
          <span class="sum"><b>{{ forms().length }}</b> forms · <b>{{ totals().fields }}</b> fields · <b>{{ totals().required }}</b> required</span>
          @if (editable()) {
            @if (editing()) { <button type="button" class="btn btn-ghost btn-sm" [disabled]="saving()" (click)="cancel()"><ff-icon name="close" [size]="14" />Close editing</button> }
            @else { <button type="button" class="btn btn-ghost btn-sm" (click)="startEdit()"><ff-icon name="edit" [size]="14" />Edit forms</button> }
          }
        </div>
      }
      @if (saveError()) { <div class="err" role="alert">{{ saveError() }}</div> }
      <div class="list">
        @for (t of forms(); track t.step.id; let i = $index) {
          <section class="blk" [attr.aria-label]="'Form for ' + t.step.name_en">
            <div class="hd">
              <span class="ntile" [style.--c]="color(t.step.role)">{{ i + 1 }}</span>
              <div class="grow"><b>{{ t.step.name_en }}</b>@if (t.step.name_gu) { <span class="gu" lang="gu">{{ t.step.name_gu }}</span> }</div>
              @if (count(t); as n) { <span class="cnt">{{ n }} {{ n === 1 ? 'field' : 'fields' }}</span> }
              @if (t.step.role) { <span class="who" [style.--c]="color(t.step.role)"><i></i>{{ roleLabel(t.step.role) }}</span> }
              @if (editing()) {
                <span class="seg" role="group" [attr.aria-label]="'View of ' + t.step.name_en">
                  <button type="button" [attr.aria-pressed]="!isPreview(t.step.id)" (click)="setPreview(t.step.id, false)"><ff-icon name="edit" [size]="13" />Edit</button>
                  <button type="button" [attr.aria-pressed]="isPreview(t.step.id)" (click)="setPreview(t.step.id, true)"><ff-icon name="eye" [size]="13" />Preview</button>
                </span>
              }
            </div>
            @if (t.earlier.length && !isPreview(t.step.id)) {
              <div class="earlier"><ff-icon name="lock" [size]="13" />Shown read-only:
                @for (e of t.earlier; track $index) { <span class="pill" [title]="'From ' + e.from">{{ e.label }}</span> }
              </div>
            }
            @if (isPreview(t.step.id)) {
              <div class="pv">
                <div class="pv-top"><ff-icon name="tasks" [size]="14" />Preview: what the {{ t.step.role ? roleLabel(t.step.role) : 'officer' }} sees</div>
                <div class="pv-body" [class.solo]="!t.earlier.length">
                  @if (t.earlier.length) {
                    <div class="pv-card pv-so">
                      <div class="pv-h"><ff-icon name="lock" [size]="14" />Application so far</div>
                      @for (e of t.earlier; track $index) { <div class="pv-kv"><span>{{ e.label }}</span><b>-</b></div> }
                    </div>
                  }
                  <div class="pv-card">
                    <div class="pv-h">Your answers</div>
                    <div class="pv-fields">
                      @for (f of draftFields(t.step.id); track f.key) {
                        <div class="f">
                          <div class="lb"><span class="en" [class.untitled]="!f.label_en.trim()">{{ f.label_en.trim() || 'Untitled question' }}@if (f.required) { <span class="req" aria-label="required">*</span> }</span>@if (f.label_gu) { <span class="gu" lang="gu">{{ f.label_gu }}</span> }</div>
                          <ng-container *ngTemplateOutlet="ctl; context: { $implicit: f }" />
                        </div>
                      }
                      @for (a of addedShown(t); track a.field.key) {
                        <div class="f">
                          <div class="lb"><span class="en">{{ a.field.label_en }}<span class="req" aria-label="required">*</span></span>@if (a.field.label_gu) { <span class="gu" lang="gu">{{ a.field.label_gu }}</span> }</div>
                          <ng-container *ngTemplateOutlet="ctl; context: { $implicit: a.field }" />
                        </div>
                      } @empty { @if (!draftFields(t.step.id).length) { <div class="none" style="padding:0">No questions: the officer only completes this step</div> } }
                    </div>
                    <div class="pv-foot"><span class="pv-btn"><ff-icon name="check" [size]="14" />Complete task</span></div>
                  </div>
                </div>
              </div>
            }
            @if (editing() && !isPreview(t.step.id) && draftFields(t.step.id).length) {
              <div class="ed">
                <div class="ed-row th" aria-hidden="true"><span>Label</span><span>Gujarati label</span><span>Type</span><span>Required</span><span></span></div>
                @for (f of draftFields(t.step.id); track f.key; let j = $index; let last = $last) {
                  <div class="ed-row">
                    <input class="input" [class.bad]="!f.label_en.trim()" [value]="f.label_en" maxlength="120" placeholder="Question" [attr.aria-label]="'Label of field ' + (j + 1)" (input)="patch(t.step.id, j, { label_en: $any($event.target).value })" />
                    <input class="input" lang="gu" [value]="f.label_gu ?? ''" maxlength="120" placeholder="ગુજરાતી" [attr.aria-label]="'Gujarati label of field ' + (j + 1)" (input)="patch(t.step.id, j, { label_gu: $any($event.target).value || null })" />
                    <select class="input sel" [attr.aria-label]="'Type of field ' + (j + 1)" [disabled]="!!ruleOf(f.key)" (change)="patch(t.step.id, j, { type: $any($event.target).value })">
                      @for (g of groupsFor(f); track g.name) {
                        <optgroup [label]="g.name">
                          @for (o of g.types; track o.v) { <option [value]="o.v" [selected]="o.v === (f.type ?? 'text')">{{ o.l }}</option> }
                        </optgroup>
                      }
                    </select>
                    <span class="rq"><button type="button" class="switch" role="switch" [attr.aria-checked]="f.required" [attr.aria-label]="'Required: ' + (f.label_en || 'field ' + (j + 1))" (click)="patch(t.step.id, j, { required: !f.required })"></button>{{ f.required ? 'Yes' : 'No' }}</span>
                    <span class="acts">
                      <button type="button" class="ib" [disabled]="j === 0" [attr.aria-label]="'Move field ' + (j + 1) + ' up'" (click)="move(t.step.id, j, -1)"><ff-icon name="up" [size]="15" /></button>
                      <button type="button" class="ib" [disabled]="last" [attr.aria-label]="'Move field ' + (j + 1) + ' down'" (click)="move(t.step.id, j, 1)"><ff-icon name="down" [size]="15" /></button>
                      @if (ruleOf(f.key); as r) {
                        <span class="ib lockd" [title]="'Used by the rule ' + r" [attr.aria-label]="'Used by the rule ' + r + ', cannot be removed'"><ff-icon name="lock" [size]="14" /></span>
                      } @else {
                        <button type="button" class="ib del" [attr.aria-label]="'Remove field ' + (j + 1)" (click)="remove(t.step.id, j)"><ff-icon name="trash" [size]="15" /></button>
                      }
                    </span>
                  </div>
                  @if (f.type === 'boolean' && !ruleOf(f.key) && isNew(f.key)) {
                    <div class="ed-note">
                      <ff-icon name="info" [size]="13" />No rule uses this answer yet, so both answers go to the same next step.
                      @if (aiReady()) { <button type="button" class="lnk" (click)="askRoute(t.step, f)">Ask Forge AI to route it</button> }
                    </div>
                  }
                }
              </div>
            }
            @if (!isPreview(t.step.id) && ((!editing() && t.own.length) || addedShown(t).length)) {
              <div class="fields">
                @if (!editing()) {
                  @for (f of t.own; track f.key) {
                    <div class="f">
                      <div class="lb"><span class="en">{{ f.label_en }}@if (f.required) { <span class="req" aria-label="required">*</span> }</span><span class="gu" lang="gu" [title]="f.label_gu ?? ''">{{ f.label_gu }}</span></div>
                      <ng-container *ngTemplateOutlet="ctl; context: { $implicit: f }" />
                    </div>
                  }
                }
                @for (a of addedShown(t); track a.field.key) {
                  <div class="f auto">
                    <div class="lb"><span class="en">{{ a.field.label_en }}<span class="req" aria-label="required">*</span></span><span class="gu" lang="gu" [title]="a.field.label_gu ?? ''">{{ a.field.label_gu }}</span></div>
                    <ng-container *ngTemplateOutlet="ctl; context: { $implicit: a.field }" />
                    <span class="auto-n"><ff-icon name="steps" [size]="12" />Asked for the rule "{{ a.rule }}"</span>
                  </div>
                }
              </div>
            } @else if (!editing() && !t.own.length) {
              <div class="none">No questions: the officer only completes this step</div>
            }
            @if (editing() && !isPreview(t.step.id)) {
              <div class="ed-add">
                  <button type="button" class="btn btn-ghost btn-sm" (click)="addField(t.step.id)"><ff-icon name="plus" [size]="14" />Add field</button>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="addDecision(t)"><ff-icon name="approve" [size]="14" />Add approve / reject</button>
                  @if (aiReady()) { <button type="button" class="btn btn-ghost btn-sm ai" (click)="askForm(t.step)"><ff-icon name="sparkle" [size]="14" />Fill with Forge AI</button> }
              </div>
            }
          </section>
        } @empty { <div class="empty-v">This workflow has no tasks for people.</div> }
      </div>
      @if (dirty()) {
        <div class="savebar" role="region" aria-label="Unsaved form changes">
          <span>{{ invalid() ? 'Every field needs a label' : 'Unsaved form changes' }}</span>
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="saving()" (click)="cancel()">Discard</button>
          <button type="button" class="btn btn-light btn-sm" [disabled]="saving() || invalid()" (click)="save()">{{ saving() ? 'Saving…' : 'Save as new version' }}</button>
        </div>
      }
      <ng-template #ctl let-f>
        @switch (f.type) {
          @case ('boolean') { <div class="fake bool"><span>Yes</span><span>No</span></div> }
          @case ('checkbox') { <div class="fake tick"><span class="bx"></span>I confirm</div> }
          @case ('textarea') { <div class="fake" style="height:72px;align-items:flex-start;padding-top:10px"><ff-icon name="edit" [size]="14" />Type here<span class="tp">{{ typeLabel(f) }}</span></div> }
          @default { <div class="fake" [class.file]="f.type === 'file'"><ff-icon [name]="icon(f)" [size]="14" />{{ hint(f) }}<span class="tp">{{ typeLabel(f) }}</span></div> }
        }
      </ng-template>
    } @else {
      <div class="list">
        @for (d of decisions(); track d.step.id) {
          <section class="blk" [attr.aria-label]="'Rule for ' + d.step.name_en">
            <div class="hd">
              <span class="ntile" style="--c:#f08a24">?</span>
              <div style="min-width:0"><b>{{ d.step.name_en }}</b>@if (d.step.name_gu) { <span class="gu" lang="gu">{{ d.step.name_gu }}</span> }</div>
            </div>
            <ul class="rules">
              <li class="th" aria-hidden="true"><span>Outcome</span><span>Condition</span><span>Next step</span></li>
              @for (r of d.routes; track r.key) {
                <li>
                  <span class="lbl" [class]="'lbl ' + tone(r.condition)"><i></i>{{ r.label || 'Route ' + ($index + 1) }}</span>
                  <span class="cond-c">@if (r.condition) { <code class="cond">{{ r.condition }}</code> } @else { <span class="cond dflt">Otherwise</span> }</span>
                  <span class="to"><ff-icon name="arrow" [size]="14" /><span class="dot" [style.--c]="color(r.role)"></span>{{ r.to }}</span>
                </li>
              }
            </ul>
          </section>
        } @empty { <div class="empty-v">This workflow has no decisions.</div> }
      </div>
    }
  `,
})
export class ModelViewsComponent {
  readonly v = input.required<VersionView>();
  readonly mode = input<'forms' | 'rules'>('forms');
  /** The owner may edit labels and required flags (SRS FR-002.3). */
  readonly editable = input(false);
  readonly saved = output<VersionView>();
  protected readonly roleLabel = roleLabel;

  protected readonly forms = computed(() => taskForms(this.v().model));
  protected readonly totals = computed(() => {
    const all = this.forms().flatMap((t) => [...t.own, ...t.added.map((a) => a.field)]);
    return { fields: all.length, required: all.filter((f) => f.required).length };
  });

  // ───── Editing labels and required flags ─────
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);
  private readonly draft = signal<Record<string, FormField[]>>({});
  protected readonly dirty = computed(() => {
    const d = this.draft();
    return this.v().model.steps.some((s) => d[s.id] && JSON.stringify(d[s.id]) !== JSON.stringify(s.form ?? []));
  });
  protected readonly invalid = computed(() => Object.values(this.draft()).some((fs) => fs.some((f) => !f.label_en.trim())));

  constructor() {
    effect(() => { this.v(); this.draft.set({}); this.newKeys.set(new Set()); this.editing.set(false); this.saveError.set(null); }, { allowSignalWrites: true });
  }

  protected draftFields(stepId: string) { return this.draft()[stepId] ?? []; }
  protected startEdit() {
    const d: Record<string, FormField[]> = {};
    for (const s of this.v().model.steps) if (s.type === 'userTask') d[s.id] = (s.form ?? []).map((f) => ({ ...f }));
    this.draft.set(d);
    this.newKeys.set(new Set());
    this.saveError.set(null);
    this.editing.set(true);
  }
  protected cancel() { this.draft.set({}); this.newKeys.set(new Set()); this.preview.set(new Set()); this.editing.set(false); this.saveError.set(null); }
  protected patch(stepId: string, i: number, p: Partial<FormField>) {
    this.draft.update((d) => ({ ...d, [stepId]: d[stepId].map((f, j) => (j === i ? { ...f, ...p } : f)) }));
  }
  // ───── Building forms: add, remove, reorder, decision preset, Forge AI ─────
  /** Forge AI can take a request (the owner's chat panel is open and not locked). */
  readonly aiReady = input(false);
  /** Text to put in the Forge AI box. */
  readonly askAi = output<string>();
  /** Fields added in this editing session; their key is made from the label when saved. */
  private readonly newKeys = signal<Set<string>>(new Set());
  /** Steps showing the live preview instead of the editor. */
  private readonly preview = signal<Set<string>>(new Set());
  protected isPreview(id: string) { return this.editing() && this.preview().has(id); }
  protected setPreview(id: string, on: boolean) {
    this.preview.update((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  }
  /** Fields the officer will see: the draft while editing, else the saved form, plus fields rules ask for. */
  protected count(t: TaskForm) { return (this.editing() ? this.draftFields(t.step.id).length : t.own.length) + this.addedShown(t).length; }
  private seq = 0;

  /** Every variable a rule reads, with the name of that rule. */
  private readonly ruleVars = computed(() => {
    const m = this.v().model, out = new Map<string, string>();
    for (const f of m.flows) {
      const d = m.steps.find((s) => s.id === f.source);
      for (const x of vars(f.condition)) if (!out.has(x.name)) out.set(x.name, d?.name_en ?? f.source);
    }
    return out;
  });
  protected ruleOf(key: string) { return this.ruleVars().get(key) ?? null; }
  protected isNew(key: string) { return this.newKeys().has(key); }
  protected groupsFor(f: FormField) { return typeGroups(f.type); }
  /** Rule-asked fields not yet taken into the draft form. */
  protected addedShown(t: TaskForm) {
    if (!this.editing()) return t.added;
    const keys = new Set(this.draftFields(t.step.id).map((f) => f.key));
    return t.added.filter((a) => !keys.has(a.field.key));
  }
  private usedKeys() {
    const out = new Set<string>(this.ruleVars().keys());
    for (const s of this.v().model.steps) for (const f of s.form ?? []) out.add(f.key);
    for (const fs of Object.values(this.draft())) for (const f of fs) out.add(f.key);
    return out;
  }
  private uniqueKey(base: string, taken: Set<string>) {
    let k = base, n = 2;
    while (taken.has(k)) k = base + n++;
    return k;
  }
  private push(stepId: string, f: FormField, isNew = true) {
    this.draft.update((d) => ({ ...d, [stepId]: [...(d[stepId] ?? []), f] }));
    if (isNew) this.newKeys.update((s) => new Set(s).add(f.key));
  }
  protected addField(stepId: string) {
    this.push(stepId, { key: this.uniqueKey('newField' + ++this.seq, this.usedKeys()), label_en: '', label_gu: null, type: 'text', required: false });
    this.focusLast(stepId);
  }
  /** A required Yes / No question. If the next rule already asks a yes/no value, this field answers it. */
  protected addDecision(t: TaskForm) {
    const wanted = this.addedShown(t).find((a) => a.field.type === 'boolean');
    if (wanted) {
      this.push(t.step.id, { ...wanted.field, type: 'boolean', required: true }, false);
      return;
    }
    const base = t.step.id.replace(/[^A-Za-z0-9]/g, '').replace(/^[^A-Za-z]+/, '') || 'step';
    this.push(t.step.id, { key: this.uniqueKey(base + 'Approved', this.usedKeys()), label_en: 'Approved?', label_gu: 'મંજૂર છે?', type: 'boolean', required: true });
  }
  protected remove(stepId: string, i: number) {
    this.draft.update((d) => ({ ...d, [stepId]: d[stepId].filter((_, j) => j !== i) }));
  }
  protected move(stepId: string, i: number, by: -1 | 1) {
    this.draft.update((d) => {
      const fs = [...d[stepId]], j = i + by;
      if (j < 0 || j >= fs.length) return d;
      [fs[i], fs[j]] = [fs[j], fs[i]];
      return { ...d, [stepId]: fs };
    });
  }
  private focusLast(stepId: string) {
    setTimeout(() => {
      const blk = [...document.querySelectorAll<HTMLElement>('ff-model-views section.blk')]
        .find((b) => b.getAttribute('aria-label') === 'Form for ' + this.v().model.steps.find((s) => s.id === stepId)?.name_en);
      const inputs = blk?.querySelectorAll<HTMLInputElement>('.ed-row:not(.th) input:not([lang])');
      inputs?.[inputs.length - 1]?.focus();
    }, 80);
  }
  protected askForm(step: Step) {
    this.askAi.emit(`Create the form for the "${step.name_en}" step${step.role ? ' (' + roleLabel(step.role) + ')' : ''}: the questions this officer must answer, with field types and which are required.`);
  }
  protected askRoute(step: Step, f: FormField) {
    this.askAi.emit(`After "${step.name_en}", if "${f.label_en || 'Approved?'}" is No, send the application back to the applicant; if Yes, continue to the next step.`);
  }
  /** A field key from its label, e.g. "Fire NOC number" → fireNocNumber. */
  private keyFrom(label: string) {
    const words = label.normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 5);
    const k = words.map((w, i) => (i ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('');
    return /^[A-Za-z]/.test(k) ? k : 'field' + k;
  }

  protected async save() {
    const m = this.v().model, fresh = this.newKeys();
    const taken = new Set([...this.usedKeys()].filter((k) => !fresh.has(k)));
    const d: Record<string, FormField[]> = {};
    for (const [id, fs] of Object.entries(this.draft())) {
      d[id] = fs.map((f) => {
        if (!fresh.has(f.key) || !f.key.startsWith('newField')) { taken.add(f.key); return f; }
        const key = this.uniqueKey(this.keyFrom(f.label_en), taken);
        taken.add(key);
        return { ...f, key };
      });
    }
    const model = { ...m, steps: m.steps.map((s) => (d[s.id] ? { ...s, form: d[s.id].map((f) => ({ ...f, label_en: f.label_en.trim(), label_gu: f.label_gu?.trim() || null })) } : s)) };
    this.saving.set(true);
    this.saveError.set(null);
    try { this.saved.emit(await saveModel(this.v().processKey, model)); } catch (e) { this.saveError.set(errorText(e)); } finally { this.saving.set(false); }
  }
  protected typeLabel(f: FormField) { return fieldType(f.type).l; }

  protected readonly decisions = computed(() => {
    const m = this.v().model;
    const stepOf = (id: string) => m.steps.find((s) => s.id === id);
    return m.steps.filter((s) => s.type === 'decision').map((step: Step) => ({
      step,
      routes: m.flows.filter((f) => f.source === step.id)
        .map((f) => ({ key: f.source + '>' + f.target + '|' + (f.condition ?? ''), label: f.label, condition: f.condition,
          to: stepOf(f.target)?.name_en ?? f.target, role: stepOf(f.target)?.role ?? null }))
        .sort((a, b) => Number(!a.condition) - Number(!b.condition)),
    }));
  });

  protected color(role: string | null | undefined) { return roleColor(role ?? null); }
  /** Green dot for a "yes" route, red for a "no" route, grey otherwise. */
  protected tone(c: string | null | undefined) {
    if (!c) return 'oth';
    if (/==\s*false\b|!=\s*true\b/.test(c)) return 'no';
    return /==\s*true\b/.test(c) ? 'yes' : 'oth';
  }
  protected icon(f: FormField) { return fieldType(f.type).icon; }
  protected hint(f: FormField) { return fieldType(f.type).hint; }
}
