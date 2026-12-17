import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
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
type TabId = 'diagram' | 'steps' | 'checks' | 'test' | 'history';

@Component({
  standalone: true,
  selector: 'ff-studio',
  imports: [
    AlertComponent, BreadcrumbComponent, DecisionFormComponent, FlowMapComponent, IconComponent, BusyComponent, LoadingComponent,
    CountDirective, MagneticDirective, SpotlightDirective, AiTagComponent, StatusTagComponent, TextareaComponent,
    ChatPanelComponent, HistoryComponent, TestRunComponent, StepEditorComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './studio.component.html',
  styleUrl: './studio.component.css',
})
export class StudioComponent {
  protected readonly session = inject(Session);
  private readonly key = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('key') ?? '')), { initialValue: '' });
  private readonly map = viewChild(FlowMapComponent);

  protected readonly v = signal<VersionView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly tab = signal<TabId>('diagram');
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
    this.tab.set('diagram');
    queueMicrotask(() => this.map()?.replay());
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
