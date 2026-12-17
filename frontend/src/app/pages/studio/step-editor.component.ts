import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { roleLabel, saveModel, type Flow, type Step, type VersionView } from '../../core/api';
import { IconComponent } from '../../shared/icon.component';
import { errorText } from '../../shared/loading.component';

type Model = VersionView['model'];
const COMMON_ROLES = ['APPLICANT', 'CLERK', 'SECTION_OFFICER', 'HEALTH_INSPECTOR', 'FIRE_OFFICER', 'JUNIOR_ENGINEER', 'TOWN_PLANNER', 'REGISTRAR'];

/**
 * Edit one step of the map by hand (SRS FR-005: every change makes a new version that is checked again).
 * Steps: name, Gujarati name, who does it, time limit; add a step after it or remove it.
 * Decisions: the question and the label of each branch.
 */
@Component({
  standalone: true,
  selector: 'ff-step-editor',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { position: absolute; top: 12px; right: 12px; width: 330px; max-height: calc(100% - 24px); z-index: 6; display: flex; }
    .box { flex: 1; display: flex; flex-direction: column; border-radius: 18px; background: var(--panel); border: 1px solid var(--line-2);
      box-shadow: 0 24px 60px -18px rgba(17,20,30,.35); animation: slide .35s var(--spring); overflow: hidden; }
    @keyframes slide { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }
    .hd { display: flex; align-items: center; gap: 12px; padding: 16px 16px 14px; border-bottom: 1px solid var(--line); }
    .stile { align-self: center; width: 36px; height: 36px; min-height: 0; border-radius: 11px; display: grid; place-items: center; color: #fff; font: 700 13px var(--f-display); flex: none; }
    .stile.dec { background: #fff3d6; color: #c98a06; }
    .hd b { display: block; font: 600 15px var(--f-display); }
    .hd small { font-size: 12px; color: var(--dim); }
    .x { margin-left: auto; width: 32px; height: 32px; border-radius: 10px; border: 0; background: var(--panel-2); color: var(--muted); display: grid; place-items: center; cursor: pointer; }
    .x:hover { background: var(--panel-3); color: var(--text); }
    .bd { flex: 1; overflow: auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
    label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 600; color: var(--muted); }
    input, select { height: 40px; padding: 0 12px; border-radius: 11px; border: 1px solid var(--line-2); background: var(--panel); color: var(--text);
      font: 500 13.5px var(--f-body); outline: none; transition: border-color .2s, box-shadow .2s; width: 100%; }
    input:focus, select:focus { border-color: var(--text); box-shadow: 0 0 0 4px var(--panel-3); }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .days { position: relative; } .days input { padding-right: 46px; -moz-appearance: textfield; }
    .days input::-webkit-outer-spin-button, .days input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; } .days span { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); font-size: 12px; color: var(--dim); pointer-events: none; }
    .sec { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); margin-top: 4px; }
    .br { display: flex; align-items: center; gap: 8px; }
    .br .to { font-size: 12px; color: var(--dim); white-space: nowrap; max-width: 110px; overflow: hidden; text-overflow: ellipsis; }
    .acts { display: flex; gap: 8px; }
    .act { flex: 1; height: 38px; border-radius: 11px; border: 1px dashed var(--line-2); background: transparent; color: var(--text); font: 500 12.5px var(--f-body);
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; transition: border-color .2s, background .2s; }
    .act:hover:not([disabled]) { border-color: var(--text); background: var(--panel-2); }
    .act.del { color: var(--bad); } .act.del:hover:not([disabled]) { border-color: var(--bad); background: var(--bad-bg); }
    .act[disabled] { opacity: .45; cursor: not-allowed; }
    .err { font-size: 12.5px; color: var(--bad); background: var(--bad-bg); padding: 10px 12px; border-radius: 10px; }
    .ft { display: flex; gap: 8px; padding: 14px 16px; border-top: 1px solid var(--line); background: var(--panel-2); }
    .ft .btn { flex: 1; justify-content: center; }
  `,
  template: `
    @if (step(); as s) {
      <form class="box" (submit)="save($event)" novalidate [attr.aria-label]="'Edit ' + s.name_en">
        <div class="hd">
          @if (s.type === 'decision') { <span class="stile dec"><ff-icon name="flows" [size]="16" /></span> }
          @else { <span class="stile" [style.background]="color()">{{ num() }}</span> }
          <div style="min-width:0"><b>{{ s.type === 'decision' ? 'Edit decision' : 'Edit step' }}</b></div>
          <button type="button" class="x" aria-label="Close" (click)="closed.emit()"><ff-icon name="close" [size]="14" /></button>
        </div>

        <div class="bd">
          <label>{{ s.type === 'decision' ? 'Question' : 'Step name' }}
            <input [value]="name()" (input)="name.set($any($event.target).value)" maxlength="80" required />
          </label>
          <label>Gujarati name
            <input lang="gu" [value]="nameGu()" (input)="nameGu.set($any($event.target).value)" maxlength="80" />
          </label>

          @if (s.type === 'userTask' || s.type === 'serviceTask') {
            <div class="two">
              <label>Who does it
                <select [value]="role()" (change)="role.set($any($event.target).value)" [disabled]="s.type === 'serviceTask'">
                  @for (r of roles(); track r) { <option [value]="r">{{ label(r) }}</option> }
                </select>
              </label>
              <label>Time limit
                <span class="days"><input type="number" min="0" max="90" [value]="sla()" (input)="sla.set(+$any($event.target).value)" /><span>days</span></span>
              </label>
            </div>
          }

          @if (s.type === 'decision') {
            <span class="sec">Branches</span>
            @for (b of branches(); track b.i) {
              <div class="br">
                <input [value]="b.label" (input)="setBranch(b.i, $any($event.target).value)" maxlength="40" [attr.aria-label]="'Label for the branch to ' + b.to" />
                <span class="to">→ {{ b.to }}</span>
              </div>
            }
          }

          @if (s.type === 'userTask' || s.type === 'serviceTask') {
            <span class="sec">Structure</span>
            <div class="acts">
              <button type="button" class="act" [disabled]="!canAdd()" (click)="addAfter()"><ff-icon name="plus" [size]="14" />Add step after</button>
              <button type="button" class="act del" [disabled]="!canRemove()" (click)="remove()"><ff-icon name="close" [size]="13" />Remove</button>
            </div>
          }
          @if (error()) { <div class="err" role="alert">{{ error() }}</div> }
        </div>

        <div class="ft">
          <button type="button" class="btn btn-ghost" (click)="closed.emit()" [disabled]="busy()">Cancel</button>
          <button type="submit" class="btn btn-primary" [disabled]="busy() || !dirty()">{{ busy() ? 'Saving…' : 'Save as v' + (v().version + 1) }}</button>
        </div>
      </form>
    }
  `,
})
export class StepEditorComponent {
  readonly v = input.required<VersionView>();
  readonly stepId = input.required<string>();
  readonly color = input('#7a5cff');
  readonly num = input(0);
  readonly saved = output<VersionView>();
  readonly closed = output<void>();

  protected readonly label = roleLabel;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly name = signal('');
  protected readonly nameGu = signal('');
  protected readonly role = signal('');
  protected readonly sla = signal(0);
  protected readonly labels = signal<string[]>([]);
  /** Structural edits (add / remove) waiting to be saved. */
  private readonly draft = signal<Model | null>(null);

  protected readonly model = computed(() => this.draft() ?? this.v().model);
  protected readonly step = computed(() => this.v().model.steps.find((s) => s.id === this.stepId()) ?? null);
  private readonly outs = computed(() => this.model().flows.filter((f) => f.source === this.stepId()));
  private readonly ins = computed(() => this.model().flows.filter((f) => f.target === this.stepId()));
  protected readonly roles = computed(() => {
    const used = this.v().model.steps.map((s) => s.role).filter((r): r is string => !!r);
    return [...new Set([...used, ...COMMON_ROLES])];
  });
  protected readonly branches = computed(() => this.outs().map((f, i) => ({
    i, label: this.labels()[i] ?? '', to: this.model().steps.find((s) => s.id === f.target)?.name_en ?? f.target,
  })));
  protected readonly canAdd = computed(() => this.outs().length === 1);
  protected readonly canRemove = computed(() => this.outs().length === 1 && this.ins().length >= 1);
  protected readonly dirty = computed(() => {
    const s = this.step();
    if (!s) return false;
    return !!this.draft() || this.name().trim() !== s.name_en || this.nameGu().trim() !== (s.name_gu ?? '')
      || (s.role ?? '') !== this.role() || (s.sla_days ?? 0) !== this.sla()
      || this.outs().some((f, i) => (this.labels()[i] ?? '') !== (f.label ?? ''));
  });

  constructor() {
    // Load the chosen step into the form.
    effect(() => {
      const s = this.step();
      untracked(() => {
        this.draft.set(null); this.error.set(null);
        this.name.set(s?.name_en ?? ''); this.nameGu.set(s?.name_gu ?? '');
        this.role.set(s?.role ?? ''); this.sla.set(s?.sla_days ?? 0);
        this.labels.set(this.v().model.flows.filter((f) => f.source === s?.id).map((f) => f.label ?? ''));
      });
    }, { allowSignalWrites: true });
  }

  protected setBranch(i: number, t: string) { this.labels.update((l) => { const c = [...l]; c[i] = t; return c; }); }

  protected addAfter() {
    const m = structuredClone(this.model()), id = this.stepId(), out = m.flows.find((f) => f.source === id)!;
    const nid = 'step_' + Date.now().toString(36);
    m.steps.splice(m.steps.findIndex((s) => s.id === id) + 1, 0,
      { id: nid, type: 'userTask', name_en: 'New step', name_gu: null, role: this.role() || 'CLERK', sla_days: 1, form: [] });
    m.flows.push({ source: nid, target: out.target, condition: null, label: null });
    out.target = nid;
    this.save(undefined, m, 'Added a step');
  }

  protected remove() {
    const m = structuredClone(this.model()), id = this.stepId(), out = m.flows.find((f) => f.source === id)!;
    m.flows = m.flows.filter((f) => f.source !== id).map((f): Flow => (f.target === id ? { ...f, target: out.target } : f));
    m.steps = m.steps.filter((s) => s.id !== id);
    this.save(undefined, m, 'Removed a step');
  }

  protected async save(e?: Event, structural?: Model, _why?: string) {
    e?.preventDefault();
    const s = this.step();
    if (!s) return;
    let m: Model;
    if (structural) m = structural;
    else {
      const name = this.name().trim();
      if (name.length < 2) { this.error.set('Give it a name of at least 2 characters.'); return; }
      if (this.sla() < 0 || this.sla() > 90) { this.error.set('Time limit must be 0 to 90 days.'); return; }
      m = structuredClone(this.model());
      const st = m.steps.find((x) => x.id === s.id) as Step;
      st.name_en = name; st.name_gu = this.nameGu().trim() || null;
      if (s.type === 'userTask') st.role = this.role() || null;
      if (s.type === 'userTask' || s.type === 'serviceTask') st.sla_days = this.sla() || null;
      let i = 0;
      m.flows = m.flows.map((f) => (f.source === s.id ? { ...f, label: (this.labels()[i++] ?? '').trim() || null } : f));
    }
    this.busy.set(true); this.error.set(null);
    try {
      this.saved.emit(await saveModel(this.v().processKey, m));
    } catch (err) {
      this.error.set(errorText(err, 'Not saved. Try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
