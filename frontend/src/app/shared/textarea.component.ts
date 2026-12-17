import { ChangeDetectionStrategy, Component, ElementRef, input, model, viewChild } from '@angular/core';

/** Labelled text box with a counter and a help / error line. */
@Component({
  standalone: true,
  selector: 'ff-textarea',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'field' },
  template: `
    <label [for]="fieldId()">{{ label() }}</label>
    <textarea #field [id]="fieldId()" class="textarea" [rows]="rows()" [maxLength]="max()" [attr.lang]="lang()"
      [attr.aria-describedby]="fieldId() + '-help'" [attr.aria-invalid]="error() ? true : null" [placeholder]="placeholder()"
      [value]="value()" (input)="value.set(field.value)" [disabled]="disabled()"></textarea>
    <div class="row spread" style="--gap:12px">
      <span [id]="fieldId() + '-help'" [class]="error() ? 'err' : 'help'">{{ error() ?? help() }}</span>
      <span class="counter">{{ value().length }} / {{ max() }}</span>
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
  readonly help = input('');
  readonly error = input<string | null>(null);
  readonly disabled = input(false);
  readonly placeholder = input('');
  readonly lang = input<string | null>(null);
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  focus() { this.field().nativeElement.focus(); }
}
