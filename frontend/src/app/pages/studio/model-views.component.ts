import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { roleLabel, type FormField, type Step, type VersionView } from '../../core/api';
import { IconComponent } from '../../shared/icon.component';
import { roleColor } from '../../shared/runtime';

const FIELD_ICON: Record<string, string> = { text: 'edit', number: 'steps', date: 'calendar', file: 'download', boolean: 'check', select: 'chevron' };

/**
 * Read-only views of what the AI generated next to the map (SRS S-03 centre tabs):
 *  - forms: the form of every task (FR-002), drawn as the officer will see it;
 *  - rules: the rule behind every decision (FR-003), as "if … go to …" rows.
 */
@Component({
  standalone: true,
  selector: 'ff-model-views',
  imports: [IconComponent],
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
    .f label { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
    .f label .req { color: var(--bad); }
    .f label .gu { font-weight: 400; color: var(--muted); }
    .fake { height: 40px; border-radius: 11px; border: 1px solid var(--line-2); background: var(--panel-2); display: flex; align-items: center; gap: 8px;
      padding: 0 12px; color: var(--dim); font-size: 13px; }
    .fake.file { border-style: dashed; }
    .fake.bool { background: none; border: 0; padding: 0; gap: 8px; }
    .fake.bool span { height: 34px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); display: grid; place-items: center; font-weight: 600; color: var(--muted); }
    .none { padding: 16px; font-size: 13px; color: var(--muted); }
    .rules { list-style: none; margin: 0; padding: 6px; }
    .rules li { display: grid; grid-template-columns: 70px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 10px; border-radius: 12px; }
    .rules li + li { border-top: 1px dashed var(--line); border-radius: 0; }
    .lbl { justify-self: start; height: 26px; padding: 0 10px; border-radius: 99px; display: inline-grid; place-items: center; font-size: 12px; font-weight: 700;
      background: var(--panel-2); border: 1px solid var(--line); }
    .cond { font: 500 12.5px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); background: var(--panel-2); border: 1px solid var(--line);
      border-radius: 9px; padding: 6px 10px; overflow-wrap: anywhere; }
    .cond.dflt { font-family: var(--f-body); color: var(--muted); }
    .to { display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 500; white-space: nowrap; }
    .to ff-icon { color: var(--dim); }
    .empty-v { padding: 40px 16px; text-align: center; color: var(--muted); font-size: 14px; }
    @media (max-width: 640px) { .rules li { grid-template-columns: 1fr; } .who { display: none; } }
  `,
  template: `
    @if (mode() === 'forms') {
      <div class="list">
        @for (s of tasks(); track s.id; let i = $index) {
          <section class="blk" [attr.aria-label]="'Form for ' + s.name_en">
            <div class="hd">
              <span class="ntile" [style.--c]="color(s.role)">{{ i + 1 }}</span>
              <div style="min-width:0"><b>{{ s.name_en }}</b>@if (s.name_gu) { <span class="gu" lang="gu">{{ s.name_gu }}</span> }</div>
              @if (s.role) { <span class="who" [style.--c]="color(s.role)"><i></i>{{ roleLabel(s.role) }}</span> }
            </div>
            @if (s.form?.length) {
              <div class="fields">
                @for (f of s.form; track f.key) {
                  <div class="f">
                    <label>{{ f.label_en }}@if (f.required) { <span class="req" aria-label="required">*</span> }@if (f.label_gu) { <span class="gu" lang="gu">· {{ f.label_gu }}</span> }</label>
                    @if (f.type === 'boolean') {
                      <div class="fake bool"><span>Yes</span><span>No</span></div>
                    } @else {
                      <div class="fake" [class.file]="f.type === 'file'"><ff-icon [name]="icon(f)" [size]="14" />{{ hint(f) }}</div>
                    }
                  </div>
                }
              </div>
            } @else {
              <div class="none">No form fields</div>
            }
          </section>
        } @empty { <div class="empty-v">This workflow has no tasks for people.</div> }
      </div>
    } @else {
      <div class="list">
        @for (d of decisions(); track d.step.id) {
          <section class="blk" [attr.aria-label]="'Rule for ' + d.step.name_en">
            <div class="hd">
              <span class="ntile" style="--c:#f08a24">?</span>
              <div style="min-width:0"><b>{{ d.step.name_en }}</b>@if (d.step.name_gu) { <span class="gu" lang="gu">{{ d.step.name_gu }}</span> }</div>
            </div>
            <ul class="rules">
              @for (r of d.routes; track $index) {
                <li>
                  <span class="lbl">{{ r.label || 'Route ' + ($index + 1) }}</span>
                  @if (r.condition) { <code class="cond">{{ r.condition }}</code> } @else { <span class="cond dflt">Otherwise</span> }
                  <span class="to"><ff-icon name="arrow" [size]="14" />{{ r.to }}</span>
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
  protected readonly roleLabel = roleLabel;

  protected readonly tasks = computed(() => this.v().model.steps.filter((s) => s.type === 'userTask'));
  protected readonly decisions = computed(() => {
    const m = this.v().model;
    const name = (id: string) => m.steps.find((s) => s.id === id)?.name_en ?? id;
    return m.steps.filter((s) => s.type === 'decision').map((step: Step) => ({
      step,
      routes: m.flows.filter((f) => f.source === step.id)
        .map((f) => ({ label: f.label, condition: f.condition, to: name(f.target) }))
        .sort((a, b) => Number(!a.condition) - Number(!b.condition)),
    }));
  });

  protected color(role: string | null) { return roleColor(role); }
  protected icon(f: FormField) { return FIELD_ICON[f.type ?? 'text'] ?? 'edit'; }
  protected hint(f: FormField) {
    return f.type === 'file' ? 'Upload a file' : f.type === 'number' ? '0' : f.type === 'date' ? 'dd-mm-yyyy' : f.type === 'select' ? 'Choose' : 'Type here';
  }
}
