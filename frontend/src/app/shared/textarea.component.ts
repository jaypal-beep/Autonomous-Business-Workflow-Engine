import { ChangeDetectionStrategy, Component, ElementRef, input, model, viewChild } from '@angular/core';

/** UX4G textarea with counter and helper line. */
@Component({
  standalone: true,
  selector: 'ff-textarea',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-textarea-container {{ size() }}" [class.ux4g-textarea-error]="error()" [class.ux4g-textarea-default]="!error()">
      <label class="ux4g-label-m-default" [for]="fieldId()">{{ label() }}</label>
      <div class="ux4g-textarea">
        <textarea #field [id]="fieldId()" class="ux4g-textarea-input" [rows]="rows()" [maxLength]="max()" [attr.lang]="lang()"
          [attr.aria-describedby]="fieldId() + '-help'" [attr.aria-invalid]="error() ? true : null" [placeholder]="placeholder()"
          [value]="value()" (input)="value.set(field.value)" [disabled]="disabled()"></textarea>
        <!-- The UX4G runtime also rewrites this counter on input; Angular sets it again from the value. -->
        <div class="ux4g-textarea-counter" [textContent]="value().length + ' / ' + max()"></div>
      </div>
      <div class="ux4g-textarea-helper" [id]="fieldId() + '-help'">
        <div class="ux4g-textarea-helper-left">
          <span class="ux4g-icon-outlined ux4g-textarea-helper-icon" aria-hidden="true">{{ error() ? 'error' : 'info' }}</span>
          <span class="ux4g-textarea-helper-text">{{ error() ?? help() }}</span>
        </div>
      </div>
    </div>
  `,
})
export class TextareaComponent {
  /** Id of the textarea itself (not `id`, which Angular would also put on this host element). */
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly value = model('');
  readonly max = input(2000);
  readonly rows = input(3);
  readonly size = input('ux4g-textarea-m');
  readonly help = input('');
  readonly error = input<string | null>(null);
  readonly disabled = input(false);
  readonly placeholder = input('');
  readonly lang = input<string | null>(null);
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  focus() { this.field().nativeElement.focus(); }
}
