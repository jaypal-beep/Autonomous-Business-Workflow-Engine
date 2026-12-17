import { ChangeDetectionStrategy, Component, input, output, signal, viewChild } from '@angular/core';
import { decide } from '../core/api';
import { AlertComponent } from './alert.component';
import { IconComponent } from './icon.component';
import { errorText } from './loading.component';
import { MagneticDirective } from './motion';
import { TextareaComponent } from './textarea.component';

/** Approve or return a submitted version (maker-checker, FR-007). A return needs a reason. */
@Component({
  standalone: true,
  selector: 'ff-decision-form',
  imports: [AlertComponent, IconComponent, MagneticDirective, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'stack', style: '--gap:14px' },
  template: `
    @if (error()) { <ff-alert kind="error" title="Not recorded">{{ error() }}</ff-alert> }
    <ff-textarea #field [fieldId]="'decision-' + approvalId()" label="Comment" [(value)]="comment" [max]="1000" [rows]="2"
      [disabled]="busy()" help="Optional when approving. When returning, say what needs to change."
      [error]="needReason() ? 'Say what needs to change, so the owner can fix it.' : null" />
    <div class="row">
      <button type="button" class="btn btn-ok" ffMagnetic [disabled]="busy()" (click)="send(true)">
        <ff-icon name="approve" />Approve
      </button>
      <button type="button" class="btn btn-ghost" [disabled]="busy()" (click)="send(false)">
        <ff-icon name="undo" />Return for changes
      </button>
      @if (busy()) { <span class="spinner sm" role="status" aria-label="Saving"></span> }
    </div>
  `,
})
export class DecisionFormComponent {
  readonly approvalId = input.required<number>();
  readonly decided = output<boolean>();
  protected readonly comment = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly needReason = signal(false);
  private readonly field = viewChild.required<TextareaComponent>('field');

  protected async send(approve: boolean) {
    const comment = this.comment().trim();
    this.needReason.set(!approve && !comment);
    if (this.needReason()) { this.field().focus(); return; }
    this.busy.set(true);
    this.error.set(null);
    try {
      await decide(this.approvalId(), approve ? 'APPROVE' : 'RETURN', comment);
      this.decided.emit(approve);
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(false);
    }
  }
}
