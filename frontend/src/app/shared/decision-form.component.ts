import { ChangeDetectionStrategy, Component, input, output, signal, viewChild } from '@angular/core';
import { decide } from '../core/api';
import { AlertComponent } from './alert.component';
import { errorText } from './loading.component';
import { TextareaComponent } from './textarea.component';

/** Approve or return a submitted version (maker-checker, FR-007). A return needs a reason. */
@Component({
  standalone: true,
  selector: 'ff-decision-form',
  imports: [AlertComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
      @if (error()) { <ff-alert kind="error" title="Not recorded">{{ error() }}</ff-alert> }
      <ff-textarea #field [fieldId]="'decision-' + approvalId()" label="Comment" [(value)]="comment" [max]="1000" [rows]="2"
        [disabled]="busy()" help="Optional when approving. When returning, say what needs to change."
        [error]="needReason() ? 'Say what needs to change, so the owner can fix it.' : null" />
      <div class="ux4g-d-flex ux4g-gap-x-s ux4g-flex-wrap">
        <button type="button" class="ux4g-btn ux4g-btn-primary ux4g-btn-m" [disabled]="busy()" (click)="send(true)">
          <span class="ux4g-icon-outlined" aria-hidden="true">verified</span>Approve
        </button>
        <button type="button" class="ux4g-btn ux4g-btn-outline-primary ux4g-btn-m" [disabled]="busy()" (click)="send(false)">
          <span class="ux4g-icon-outlined" aria-hidden="true">undo</span>Return for changes
        </button>
      </div>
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
