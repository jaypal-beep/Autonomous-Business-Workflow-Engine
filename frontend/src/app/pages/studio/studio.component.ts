import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { getLatest, goLive, roleLabel, runTest, submitForApproval, type TestRun, type VersionView } from '../../core/api';
import { Session } from '../../core/session';
import { AlertComponent } from '../../shared/alert.component';
import { BreadcrumbComponent } from '../../shared/breadcrumb.component';
import { DecisionFormComponent } from '../../shared/decision-form.component';
import { DiagramComponent } from '../../shared/diagram.component';
import { BusyComponent, LoadingComponent, errorText } from '../../shared/loading.component';
import { AiTagComponent, StatusTagComponent } from '../../shared/tags.component';
import { TextareaComponent } from '../../shared/textarea.component';
import { ChatPanelComponent } from './chat-panel.component';
import { HistoryComponent } from './history.component';
import { TestRunComponent } from './test-run.component';

const LIFECYCLE = ['Draft', 'Checked', 'Tested', 'Approved', 'Live'];
const STAGE: Record<string, number> = { DRAFT: 0, CHECKED: 1, RETURNED: 1, TESTED: 2, PENDING_APPROVAL: 2, APPROVED: 3, LIVE: 4 };
const TYPE_LABEL: Record<string, string> = { start: 'Start', end: 'End', userTask: 'Task', serviceTask: 'Automatic', decision: 'Decision' };
type TabId = 'diagram' | 'steps' | 'checks' | 'test' | 'history';

@Component({
  standalone: true,
  selector: 'ff-studio',
  imports: [
    AlertComponent, BreadcrumbComponent, DecisionFormComponent, DiagramComponent, BusyComponent, LoadingComponent,
    AiTagComponent, StatusTagComponent, TextareaComponent, ChatPanelComponent, HistoryComponent, TestRunComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './studio.component.html',
})
export class StudioComponent {
  protected readonly session = inject(Session);
  private readonly key = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('key') ?? '')), { initialValue: '' });

  protected readonly v = signal<VersionView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly tab = signal<TabId>('diagram');
  protected readonly busy = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly testRun = signal<TestRun | null>(null);
  protected readonly submitting = signal(false);
  protected readonly comment = signal('');
  protected readonly lifecycle = LIFECYCLE;
  protected readonly typeLabel = TYPE_LABEL;
  protected readonly roleLabel = roleLabel;

  protected readonly errors = computed(() => this.v()?.issues.filter((i) => i.severity === 'ERROR') ?? []);
  protected readonly warnings = computed(() => this.v()?.issues.filter((i) => i.severity === 'WARNING') ?? []);
  protected readonly stage = computed(() => STAGE[this.v()?.status ?? 'DRAFT'] ?? 0);
  protected readonly hasGu = computed(() => this.v()?.model.steps.some((s) => s.name_gu) ?? false);
  protected readonly owner = computed(() => this.session.isOwner());
  protected readonly canTest = computed(() => {
    const v = this.v();
    return !!v && this.owner() && this.errors().length === 0 && ['CHECKED', 'TESTED', 'RETURNED'].includes(v.status);
  });
  /** Testing belongs to versions still being prepared; once sent, approved or live, the button goes away. */
  protected readonly testable = computed(() => ['DRAFT', 'CHECKED', 'TESTED', 'RETURNED'].includes(this.v()?.status ?? ''));
  protected readonly testHint = computed(() =>
    this.errors().length ? 'Fix the problems in Checks first.' : 'Sends sample applications through every route.');
  protected readonly chatLock = computed(() => {
    const v = this.v();
    if (!v) return null;
    if (v.status === 'PENDING_APPROVAL') return 'This version is waiting for approval. Wait for the decision, or ask the approver to return it.';
    return null;
  });
  protected readonly tabs = computed(() => {
    const v = this.v();
    return [
      { id: 'diagram' as TabId, label: 'Diagram' },
      { id: 'steps' as TabId, label: `Steps (${v?.model.steps.length ?? 0})` },
      { id: 'checks' as TabId, label: `Checks${v?.issues.length ? ` (${v.issues.length})` : ''}` },
      { id: 'test' as TabId, label: 'Test run' },
      { id: 'history' as TabId, label: 'History' },
    ];
  });

  constructor() {
    // Load on open and whenever the route moves to another workflow.
    effect(() => {
      const key = this.key();
      if (!key) return;
      untracked(() => {
        this.v.set(null);
        this.loadError.set(null);
        this.notice.set(null);
        this.tab.set('diagram');
        const created = this.session.created();
        if (created?.processKey === key) {
          this.session.created.set(null);
          this.show(created);
        } else {
          this.load();
        }
      });
    });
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

  protected onChanged(v: VersionView) {
    this.show(v);
    const changes = v.changes ?? [];
    this.notice.set(changes.length ? `Version ${v.version}: ${changes.map((c) => c.text).join('; ')}.` : `Version ${v.version} saved. Nothing else changed.`);
  }

  protected selectTab(id: TabId) {
    this.tab.set(id);
    document.getElementById(`tab-${id}`)?.focus();
  }

  protected onTabKey(e: KeyboardEvent, i: number) {
    const t = this.tabs();
    const n = e.key === 'ArrowRight' ? (i + 1) % t.length : e.key === 'ArrowLeft' ? (i + t.length - 1) % t.length : -1;
    if (n >= 0) this.selectTab(t[n].id);
  }

  private async act(name: string, work: () => Promise<string>) {
    this.busy.set(name);
    this.actionError.set(null);
    this.notice.set(null);
    try {
      const done = await work();
      await this.load();
      this.notice.set(done);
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
      this.tab.set('test');
      return r.status === 'PASSED' ? 'Test passed. You can now send this version for approval.' : 'Test failed. See the Test run tab for where applications got stuck.';
    });
  }

  protected submit(e: Event) {
    e.preventDefault();
    this.act('submit', async () => {
      await submitForApproval(this.key(), this.comment().trim());
      this.submitting.set(false);
      this.comment.set('');
      return 'Sent for approval. An approver other than you will review it.';
    });
  }

  protected live() {
    this.act('live', async () => {
      const r = await goLive(this.key());
      return `Version ${r.version} is live. New applications use it; applications already running finish on their own version.`;
    });
  }

  protected decided(approved: boolean) {
    this.load().then(() => this.notice.set(approved ? 'Approved. The process owner can now make it live.' : 'Returned to the process owner with your comment.'));
  }
}
