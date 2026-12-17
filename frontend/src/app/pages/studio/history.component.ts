import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { fmtDateTime, getVersions, restoreVersion, type VersionRow, type VersionView } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { LoadingComponent, errorText } from '../../shared/loading.component';
import { StatusTagComponent } from '../../shared/tags.component';

const CAUSE: Record<string, string> = { GENERATE: 'Drafted by AI', CHAT: 'Changed by chat', UNDO: 'Restored', MANUAL: 'Edited', FIX: 'Fixed' };

/** Every version is kept. Restoring copies an old version into a new one, so nothing is ever lost. */
@Component({
  standalone: true,
  selector: 'ff-history',
  imports: [AlertComponent, LoadingComponent, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows(); as rows) {
      <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
        @if (error()) { <ff-alert kind="error" title="Not restored">{{ error() }}</ff-alert> }
        <div class="ux4g-table-responsive ux4g-table-rounded">
          <table class="ux4g-table ux4g-table-m">
            <caption class="ux4g-sr-only">Versions of this workflow, newest first</caption>
            <thead><tr><th>Version</th><th>How it was made</th><th>Status</th><th>By</th><th>When</th><th><span class="ux4g-sr-only">Action</span></th></tr></thead>
            <tbody>
              @for (r of rows; track r.number) {
                <tr>
                  <td>{{ r.number }}{{ r.number === v().version ? ' (current)' : '' }}{{ r.number === v().liveVersion ? ' · live' : '' }}</td>
                  <td>{{ cause[r.cause] || r.cause }}</td>
                  <td><ff-status-tag [status]="r.status" /></td>
                  <td>{{ r.author }}</td>
                  <td>{{ when(r.createdAt) }}</td>
                  <td>
                    @if (canRestore() && r.number !== v().version) {
                      <button type="button" class="ux4g-btn ux4g-btn-text-primary ux4g-btn-s" [disabled]="busy() !== null" (click)="restore(r.number)">
                        <span class="ux4g-icon-outlined" aria-hidden="true">undo</span>
                        {{ busy() === r.number ? 'Restoring…' : 'Restore version ' + r.number }}
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    } @else if (error()) {
      <ff-alert kind="error" title="History couldn't be loaded">{{ error() }}</ff-alert>
    } @else {
      <ff-loading label="Loading versions" />
    }
  `,
})
export class HistoryComponent {
  readonly v = input.required<VersionView>();
  readonly canRestore = input(false);
  readonly restored = output<VersionView>();
  protected readonly rows = signal<VersionRow[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal<number | null>(null);
  protected readonly cause = CAUSE;
  protected readonly when = fmtDateTime;

  constructor() {
    effect(() => {
      const v = this.v();
      getVersions(v.processKey).then((r) => this.rows.set(r)).catch((e) => this.error.set(errorText(e)));
    });
  }

  protected async restore(n: number) {
    this.busy.set(n);
    this.error.set(null);
    try { this.restored.emit(await restoreVersion(this.v().processKey, n)); } catch (e) { this.error.set(errorText(e)); } finally { this.busy.set(null); }
  }
}
