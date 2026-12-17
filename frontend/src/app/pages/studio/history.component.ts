import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { fmtDateTime, getVersions, restoreVersion, type VersionRow, type VersionView } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { IconComponent } from '../../shared/icon.component';
import { errorText } from '../../shared/loading.component';
import { StatusTagComponent } from '../../shared/tags.component';

const CAUSE: Record<string, { label: string; icon: string }> = {
  GENERATE: { label: 'Forged by AI', icon: 'ai' }, CHAT: { label: 'Changed by chat', icon: 'chat' }, UNDO: { label: 'Restored', icon: 'undo' },
  MANUAL: { label: 'Edited', icon: 'edit' }, FIX: { label: 'Fixed', icon: 'check' },
};

/** Every version is kept. Restoring copies an old version into a new one, so nothing is ever lost. */
@Component({
  standalone: true,
  selector: 'ff-history',
  imports: [AlertComponent, IconComponent, StatusTagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ol { list-style: none; padding: 0 0 0 22px; position: relative; display: flex; flex-direction: column; gap: 10px; }
    ol::before { content: ""; position: absolute; left: 8px; top: 10px; bottom: 10px; width: 2px; border-radius: 2px; background: linear-gradient(var(--saffron), var(--violet), transparent); }
    li { position: relative; display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: 14px; background: var(--panel-2); flex-wrap: wrap;
      opacity: 0; animation: ff-up .6s var(--ease) forwards; animation-delay: calc(var(--i) * 70ms); transition: transform .35s var(--ease); }
    li:hover { transform: translateX(4px); }
    li::before { content: ""; position: absolute; left: -19px; top: 50%; width: 10px; height: 10px; margin-top: -5px; border-radius: 50%; background: var(--bg); border: 2px solid var(--saffron); }
    li.cur::before { background: var(--saffron); box-shadow: 0 0 12px var(--saffron); }
    .ic { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: rgba(139,108,255,.14); color: var(--violet-2); flex: none; }
  `,
  template: `
    @if (error()) { <div style="margin-bottom:12px"><ff-alert kind="error" title="That didn't work">{{ error() }}</ff-alert></div> }
    @if (rows(); as rows) {
      <ol aria-label="Versions, newest first">
        @for (r of rows; track r.number; let i = $index) {
          <li [class.cur]="r.number === v().version" [style.--i]="i">
            <span class="ic"><ff-icon [name]="cause(r.cause).icon" [size]="16" /></span>
            <div class="grow">
              <b>Version {{ r.number }}</b>{{ r.number === v().version ? ' · current' : '' }}{{ r.number === v().liveVersion ? ' · live' : '' }}
              <div class="small muted">{{ cause(r.cause).label }} by {{ r.author }}, {{ when(r.createdAt) }}</div>
            </div>
            <ff-status-tag [status]="r.status" />
            @if (canRestore() && r.number !== v().version) {
              <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy() !== null" (click)="restore(r.number)">
                <ff-icon name="undo" [size]="15" />{{ busy() === r.number ? 'Restoring…' : 'Restore' }}<span class="sr-only"> version {{ r.number }}</span>
              </button>
            }
          </li>
        }
      </ol>
    } @else if (!error()) {
      <div class="skeleton" style="height:160px" role="status" aria-label="Loading versions"></div>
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
  protected readonly when = fmtDateTime;
  protected cause(c: string) { return CAUSE[c] ?? { label: c, icon: 'edit' }; }

  constructor() {
    effect(() => {
      const v = this.v();
      getVersions(v.processKey).then((r) => this.rows.set(r)).catch((e) => this.error.set(errorText(e)));
    }, { allowSignalWrites: true });
  }

  protected async restore(n: number) {
    this.busy.set(n);
    this.error.set(null);
    try { this.restored.emit(await restoreVersion(this.v().processKey, n)); } catch (e) { this.error.set(errorText(e)); } finally { this.busy.set(null); }
  }
}
