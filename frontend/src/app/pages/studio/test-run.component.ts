import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { fmtDateTime, type TestRun } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { IconComponent } from '../../shared/icon.component';

/** Result of a test run: one card per sample application, with the route it took. */
@Component({
  standalone: true,
  selector: 'ff-test-run',
  imports: [AlertComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sum { display: flex; align-items: center; gap: 18px; padding: 16px 18px; border-radius: 18px; background: var(--panel-2); border: 1px solid var(--line); flex-wrap: wrap; }
    .ring { --p: 0; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font: 800 16px var(--f-display); flex: none;
      background: radial-gradient(closest-side, var(--panel-solid) 76%, transparent 78% 100%), conic-gradient(var(--ok) calc(var(--p) * 1%), var(--line) 0); }
    .ring.bad { background: radial-gradient(closest-side, var(--panel-solid) 76%, transparent 78% 100%), conic-gradient(var(--bad) calc(var(--p) * 1%), var(--line) 0); }
    .case { padding: 14px 16px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel-2); opacity: 0;
      animation: ff-up .6s var(--ease) forwards; animation-delay: calc(var(--i) * 80ms); transition: border-color .3s, transform .35s var(--ease); }
    .case:hover { border-color: var(--line-2); transform: translateY(-2px); }
    .route { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
    .route span { padding: 3px 9px; border-radius: 8px; font-size: 12px; background: var(--panel-3); }
    .route span.end { background: var(--ok-bg); color: var(--ok); font-weight: 600; }
    .route ff-icon { color: var(--dim); }
  `,
  template: `
    @if (run(); as run) {
      <div class="stack" style="--gap:12px">
        <div class="sum">
          <span class="ring" [class.bad]="run.status !== 'PASSED'" [style.--p]="pct(run)">{{ passed(run) }}/{{ run.cases.length }}</span>
          <div class="grow">
            <b class="h3">{{ run.status === 'PASSED' ? 'Test passed' : 'Test failed' }}</b>
            <p class="small muted">{{ run.stepsCovered }} of {{ run.stepsTotal }} steps reached by {{ run.cases.length }} sample applications.
              @if (run.notReached.length) { Never reached: {{ run.notReached.join(', ') }}. } Run by {{ run.ranBy }}, {{ when(run.ranAt) }}.</p>
          </div>
        </div>
        <ul class="stack" style="--gap:10px">
          @for (c of run.cases; track c.name; let i = $index) {
            <li class="case" [style.--i]="i">
              <div class="row spread">
                <b>{{ c.name }}</b>
                @if (c.passed) { <span class="pill pill-ok"><ff-icon name="check" [size]="12" [stroke]="3" />Finished</span> }
                @else { <span class="pill pill-bad"><ff-icon name="error" [size]="12" />Stuck</span> }
              </div>
              <p class="tiny dim">{{ values(c.variables) }}</p>
              <div class="route">
                @for (p of c.path; track $index; let last = $last) { <span>{{ p.name }}</span>@if (!last || c.endedAt) { <ff-icon name="chevron" [size]="12" /> } }
                @if (c.endedAt) { <span class="end">{{ c.endedAt }}</span> }
              </div>
              @if (!c.passed) { <p class="small" style="color:var(--bad);margin-top:8px">{{ c.message }}</p> }
            </li>
          }
        </ul>
      </div>
    } @else {
      <ff-alert kind="info" title="Not tested yet">Run a test to send sample applications through every route of this workflow.</ff-alert>
    }
  `,
})
export class TestRunComponent {
  readonly run = input<TestRun | null>(null);
  protected readonly when = fmtDateTime;
  protected passed(r: TestRun) { return r.cases.filter((c) => c.passed).length; }
  protected pct(r: TestRun) { return r.cases.length ? Math.round((this.passed(r) / r.cases.length) * 100) : 0; }
  protected values(vars: Record<string, unknown>) {
    return Object.entries(vars).map(([k, v]) => `${k}: ${typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}`).join(' · ') || 'Default values';
  }
}
