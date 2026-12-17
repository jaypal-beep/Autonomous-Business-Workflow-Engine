import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { fmtDateTime, type TestRun } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { TagComponent } from '../../shared/tags.component';

/** Result of a test run: one row per sample application, with the route it took. */
@Component({
  standalone: true,
  selector: 'ff-test-run',
  imports: [AlertComponent, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (run(); as run) {
      <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
        <ff-alert [kind]="run.status === 'PASSED' ? 'success' : 'error'" [title]="run.status === 'PASSED' ? 'Test passed' : 'Test failed'">
          {{ run.cases.length }} sample applications, {{ run.stepsCovered }} of {{ run.stepsTotal }} steps reached.
          @if (run.notReached.length) { Never reached: {{ run.notReached.join(', ') }}. }
          Run by {{ run.ranBy }}, {{ when(run.ranAt) }}.
        </ff-alert>
        <div class="ux4g-table-responsive ux4g-table-rounded">
          <table class="ux4g-table ux4g-table-m">
            <caption class="ux4g-sr-only">Sample applications and the route each one took</caption>
            <thead><tr><th>Sample</th><th>Values</th><th>Route</th><th>Result</th></tr></thead>
            <tbody>
              @for (c of run.cases; track c.name) {
                <tr>
                  <td>{{ c.name }}</td>
                  <td>{{ values(c.variables) }}</td>
                  <td>{{ route(c.path, c.endedAt) }}</td>
                  <td>
                    @if (c.passed) {
                      <ff-tag look="ux4g-tag-outline-success" icon="check_circle">Finished</ff-tag>
                    } @else {
                      <ff-tag look="ux4g-tag-filled-error" icon="error">Stuck</ff-tag>
                      <p class="ux4g-body-s-default">{{ c.message }}</p>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    } @else {
      <ff-alert kind="info" title="Not tested yet">Run a test to send sample applications through every route of this workflow.</ff-alert>
    }
  `,
})
export class TestRunComponent {
  readonly run = input<TestRun | null>(null);
  protected readonly when = fmtDateTime;

  protected values(vars: Record<string, unknown>) {
    const shown = Object.entries(vars).map(([k, v]) => `${k}: ${typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}`);
    return shown.join(', ') || '-';
  }

  protected route(path: { name: string }[], endedAt: string | null) {
    return path.map((p) => p.name).join(' → ') + (endedAt ? ` → ${endedAt}` : '');
  }
}
