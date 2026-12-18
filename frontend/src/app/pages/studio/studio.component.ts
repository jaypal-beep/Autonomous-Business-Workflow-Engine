import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild, HostListener } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { fmtDateTime, getLatest, goLive, roleLabel, runTest, submitForApproval, type TestRun, type VersionView } from '../../core/api';
import { Session } from '../../core/session';
import { AlertComponent } from '../../shared/alert.component';
import { BreadcrumbComponent } from '../../shared/breadcrumb.component';
import { DecisionFormComponent } from '../../shared/decision-form.component';
import { FlowMapComponent } from '../../shared/flow-map.component';
import { IconComponent } from '../../shared/icon.component';
import { BusyComponent, LoadingComponent, errorText } from '../../shared/loading.component';
import { CountDirective, MagneticDirective, SpotlightDirective, confetti, reducedMotion } from '../../shared/motion';
import { AiTagComponent, StatusTagComponent } from '../../shared/tags.component';
import { TextareaComponent } from '../../shared/textarea.component';
import { ChatPanelComponent } from './chat-panel.component';
import { ModelViewsComponent } from './model-views.component';
import { HistoryComponent } from './history.component';
import { TestRunComponent } from './test-run.component';
import { StepEditorComponent } from './step-editor.component';

const LIFECYCLE = ['Drafted', 'Checked', 'Tested', 'In review', 'Approved', 'Live'];
const STAGE: Record<string, number> = { DRAFT: 0, CHECKED: 1, RETURNED: 1, TESTED: 2, PENDING_APPROVAL: 3, APPROVED: 4, LIVE: 5 };
const TYPE: Record<string, { label: string; icon: string }> = {
  start: { label: 'Start', icon: 'play' }, end: { label: 'End', icon: 'check' }, userTask: { label: 'Task', icon: 'user' },
  serviceTask: { label: 'Automatic', icon: 'bolt' }, decision: { label: 'Decision', icon: 'flows' },
};
const FORGE_LINES = ['Reading the description…', 'Finding the roles…', 'Adding the rules…', 'Checking every path can finish…', 'Drawing the map…'];
type TabId = 'diagram' | 'steps' | 'forms' | 'rules' | 'checks' | 'test' | 'history';

@Component({
  standalone: true,
  selector: 'ff-studio',
  imports: [
    AlertComponent, BreadcrumbComponent, DecisionFormComponent, FlowMapComponent, IconComponent, BusyComponent, LoadingComponent,
    CountDirective, MagneticDirective, SpotlightDirective, AiTagComponent, StatusTagComponent, TextareaComponent,
    ChatPanelComponent, HistoryComponent, TestRunComponent, StepEditorComponent, ModelViewsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './studio.component.html',
  styleUrl: './studio.component.css',
})
export class StudioComponent {
  protected readonly session = inject(Session);
  private readonly key = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('key') ?? '')), { initialValue: '' });
  private readonly map = viewChild(FlowMapComponent);
  private readonly chat = viewChild(ChatPanelComponent);
  /** Put a request into the Forge AI box (from the Forms tab) for the owner to check and send. */
  protected askAi(text: string) { this.chat()?.prefill(text); }

  protected readonly v = signal<VersionView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly tab = signal<TabId>('diagram');
  protected readonly exportOpen = signal(false);
  @HostListener('document:click', ['$event'])
  protected closeExport(e: Event) { if (this.exportOpen() && !(e.target as Element).closest?.('.exp')) this.exportOpen.set(false); }

  // ───── Export (SRS FR-018): BPMN XML, decision rules, forms, printable summary ─────
  private save(name: string, text: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.exportOpen.set(false);
  }
  private file(ext: string) { const v = this.v()!; return `${v.processKey}-v${v.version}.${ext}`; }
  protected exportBpmn() { const v = this.v(); if (v?.bpmnXml) this.save(this.file('bpmn'), v.bpmnXml, 'application/xml'); }
  protected exportRules() {
    const m = this.v()!.model;
    const rules = m.steps.filter((s) => s.type === 'decision').map((d) => ({
      id: d.id, name: d.name_en, nameGu: d.name_gu,
      routes: m.flows.filter((f) => f.source === d.id).map((f) => ({ label: f.label, condition: f.condition, to: f.target })),
    }));
    this.save(this.file('rules.json'), JSON.stringify({ process: m.key, version: this.v()!.version, decisions: rules }, null, 2), 'application/json');
  }
  protected exportForms() {
    const m = this.v()!.model;
    const forms = m.steps.filter((s) => s.type === 'userTask').map((s) => ({ step: s.id, name: s.name_en, role: s.role, fields: s.form ?? [] }));
    this.save(this.file('forms.json'), JSON.stringify({ process: m.key, version: this.v()!.version, forms }, null, 2), 'application/json');
  }
  /** A clean printable page; the browser's "Save as PDF" makes the PDF summary. */
  protected printSummary() {
    const v = this.v()!, m = v.model;
    const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const name = (id: string) => m.steps.find((s) => s.id === id)?.name_en ?? id;
    const rows = m.steps.map((s, i) => `<tr><td>${i + 1}</td><td><b>${esc(s.name_en)}</b>${s.name_gu ? `<br><span class="gu">${esc(s.name_gu)}</span>` : ''}</td>
      <td>${esc(s.type)}</td><td>${esc(s.role ? roleLabel(s.role) : '-')}</td><td>${s.sla_days ?? '-'}</td><td>${(s.form ?? []).map((f) => esc(f.label_en)).join(', ') || '-'}</td></tr>`).join('');
    const rules = m.flows.filter((f) => f.condition || f.label).map((f) =>
      `<tr><td>${esc(name(f.source))}</td><td>${esc(f.label ?? '')}</td><td><code>${esc(f.condition ?? 'otherwise')}</code></td><td>${esc(name(f.target))}</td></tr>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(m.name_en)} v${v.version}</title><style>
      body{font:13px/1.5 Inter,system-ui,sans-serif;color:#111;margin:32px}h1{font-size:22px;margin:0}h2{font-size:15px;margin:24px 0 8px}
      .meta{color:#555;margin:4px 0 16px}table{width:100%;border-collapse:collapse}th{background:#111;color:#fff;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
      th,td{padding:7px 9px;border-bottom:1px solid #ddd;vertical-align:top}.gu{color:#555}code{font-size:12px}</style></head><body>
      <h1>${esc(m.name_en)}${m.name_gu ? ' · ' + esc(m.name_gu) : ''}</h1>
      <div class="meta">Version ${v.version} · ${esc(v.status)} · ${esc(v.author ?? '')} · ${esc(fmtDateTime(v.createdAt))}</div>
      <h2>Steps</h2><table><tr><th>#</th><th>Step</th><th>Type</th><th>Who</th><th>Days</th><th>Form</th></tr>${rows}</table>
      ${rules ? `<h2>Decision rules</h2><table><tr><th>Decision</th><th>Route</th><th>If</th><th>Go to</th></tr>${rules}</table>` : ''}
      <h2>Checks</h2><p>${v.issues.length ? v.issues.map((i) => esc(i.severity + ' ' + i.code + ': ' + i.message)).join('<br>') : 'No problems found.'}</p>
      </body></html>`;
    const w = window.open('', '_blank');
    if (!w) { this.session.show({ title: 'Allow pop-ups to print the summary', bad: true }); return; }
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
    this.exportOpen.set(false);
  }
  protected readonly busy = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly testRun = signal<TestRun | null>(null);
  protected readonly submitting = signal(false);
  protected readonly comment = signal('');
  protected readonly forging = signal<string | null>(null);
  /** The step open in the manual editor. */
  protected readonly editing = signal<{ id: string; color: string; num: number } | null>(null);
  /** Owners edit by hand while the version can still change. */
  protected readonly canEdit = computed(() => this.owner() && this.v()?.status !== 'PENDING_APPROVAL');
  protected readonly lifecycle = LIFECYCLE;
  protected readonly type = TYPE;
  protected readonly roleLabel = roleLabel;
  protected readonly when = fmtDateTime;

  protected readonly errors = computed(() => this.v()?.issues.filter((i) => i.severity === 'ERROR') ?? []);
  protected readonly warnings = computed(() => this.v()?.issues.filter((i) => i.severity === 'WARNING') ?? []);
  protected readonly stage = computed(() => STAGE[this.v()?.status ?? 'DRAFT'] ?? 0);
  protected readonly owner = computed(() => this.session.isOwner());
  protected readonly canTest = computed(() => {
    const v = this.v();
    return !!v && this.owner() && this.errors().length === 0 && ['CHECKED', 'TESTED', 'RETURNED'].includes(v.status);
  });
  protected readonly testable = computed(() => ['DRAFT', 'CHECKED', 'RETURNED'].includes(this.v()?.status ?? ''));
  protected readonly chatLock = computed(() =>
    this.v()?.status === 'PENDING_APPROVAL' ? 'This version is waiting for approval. Wait for the decision, or ask the approver to return it.' : null);
  protected readonly stats = computed(() => {
    const steps = this.v()?.model.steps ?? [];
    const work = steps.filter((s) => s.type === 'userTask' || s.type === 'serviceTask');
    return {
      steps: work.length,
      days: work.reduce((a, s) => a + (s.sla_days ?? 0), 0),
      roles: new Set(work.map((s) => s.role).filter(Boolean)).size,
      problems: this.errors().length,
    };
  });
  protected readonly tabs = computed(() => {
    const v = this.v();
    return [
      { id: 'diagram' as TabId, label: 'Map', n: null as number | null },
      { id: 'steps' as TabId, label: 'Steps', n: v?.model.steps.length ?? 0 },
      { id: 'forms' as TabId, label: 'Forms', n: v?.model.steps.filter((s) => s.type === 'userTask').length ?? 0 },
      { id: 'rules' as TabId, label: 'Rules', n: v?.model.steps.filter((s) => s.type === 'decision').length ?? 0 },
      { id: 'checks' as TabId, label: 'Checks', n: v?.issues.length || null },
      { id: 'test' as TabId, label: 'Test run', n: null },
      { id: 'history' as TabId, label: 'History', n: null },
    ];
  });

  constructor() {
    effect(() => {
      const key = this.key();
      if (!key) return;
      untracked(() => {
        this.v.set(null);
        this.loadError.set(null);
        this.tab.set('diagram');
        const created = this.session.created();
        if (created?.processKey === key) {
          this.session.created.set(null);
          this.show(created);
        } else {
          this.load();
        }
      });
    }, { allowSignalWrites: true });
  }

  private async load() {
    try {
      this.show(await getLatest(this.key()));
    } catch (e) {
      this.loadError.set(errorText(e, 'Not found'));
    }
  }

  protected show(v: VersionView) {
    this.v.set(v);
    this.testRun.set(v.testRun ?? null);
  }

  /** Play the forge animation, then draw the map again. */
  protected async forge() {
    this.tab.set('diagram');
    const rm = reducedMotion();
    for (const line of FORGE_LINES) {
      this.forging.set(line);
      await new Promise((r) => setTimeout(r, rm ? 0 : 420));
    }
    this.forging.set(null);
    this.map()?.replay();
  }

  protected onChanged(v: VersionView) {
    this.editing.set(null);
    this.show(v);
    // Stay where the owner is working (Forms, Rules…); only the map replays its draw-in.
    if (this.tab() === 'diagram') queueMicrotask(() => this.map()?.replay());
    const changes = v.changes ?? [];
    this.session.show({ title: `Version ${v.version} saved`, text: changes.length ? changes.map((c) => c.text).join('; ') : 'Nothing else changed.' });
  }

  protected onTabKey(e: KeyboardEvent, i: number) {
    const t = this.tabs();
    const n = e.key === 'ArrowRight' ? (i + 1) % t.length : e.key === 'ArrowLeft' ? (i + t.length - 1) % t.length : -1;
    if (n < 0) return;
    this.tab.set(t[n].id);
    document.getElementById(`tab-${t[n].id}`)?.focus();
  }

  private async act(name: string, work: () => Promise<void>) {
    this.busy.set(name);
    this.actionError.set(null);
    try {
      await work();
      await this.load();
      this.session.refreshCounts();
    } catch (e) {
      this.actionError.set(errorText(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected test() {
    if (!this.canTest()) return;
    this.act('test', async () => {
      const r = await runTest(this.key());
      this.tab.set('diagram');
      const main = r.cases.find((c) => c.passed) ?? r.cases[0];
      if (main) await this.map()?.runToken(main.path.map((p) => p.stepId));
      const ok = r.cases.filter((c) => c.passed).length;
      this.session.show(r.status === 'PASSED'
        ? { title: `${ok} of ${r.cases.length} test cases passed`, text: 'Every path reaches an end. You can send it for approval.' }
        : { title: 'Test failed', text: 'See the Test run tab for where applications got stuck.', bad: true });
    });
  }

  protected submit(e: Event) {
    e.preventDefault();
    this.act('submit', async () => {
      await submitForApproval(this.key(), this.comment().trim());
      this.submitting.set(false);
      this.comment.set('');
      this.session.show({ title: 'Sent for approval', text: 'An approver other than you will review it.' });
    });
  }

  protected live(e: MouseEvent) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.act('live', async () => {
      const r = await goLive(this.key());
      confetti(b.left + b.width / 2, b.top);
      this.session.show({ title: `Version ${r.version} is live`, text: 'Citizens can apply now. Running applications finish on their own version.' });
    });
  }

  protected decided(approved: boolean) {
    this.load().then(() => {
      this.session.refreshCounts();
      this.session.show(approved
        ? { title: 'Approved', text: 'The process owner can now make it live.' }
        : { title: 'Returned', text: 'Sent back to the process owner with your comment.' });
    });
  }
}
