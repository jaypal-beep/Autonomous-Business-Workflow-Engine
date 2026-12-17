import { ChangeDetectionStrategy, Component, effect, input, output, signal, viewChild } from '@angular/core';
import { getConversation, refine, type Turn, type VersionView } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { BusyComponent, errorText } from '../../shared/loading.component';
import { TextareaComponent } from '../../shared/textarea.component';

const EXAMPLES = ['Add a fire NOC step for shops over 500 sq ft, 3 days, fire officer', 'Give the clerk 1 day instead of 2'];

/** Change the workflow by chat (FR-005). Each request makes a new, re-checked version; nothing is edited in place. */
@Component({
  standalone: true,
  selector: 'ff-chat-panel',
  imports: [AlertComponent, BusyComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ux4g-card ux4g-card-outline" aria-labelledby="chat-title">
      <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
        <div>
          <h2 id="chat-title" class="ux4g-heading-s-strong">Change with AI</h2>
          <p class="ux4g-body-s-default ux4g-text-neutral-secondary">
            Ask in plain words. Each change makes a new version that is checked again; you can always go back.
          </p>
        </div>

        @if (turns().length) {
          <ul class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-xs" aria-label="Recent conversation">
            @for (t of turns(); track $index) {
              <li class="ux4g-p-s ux4g-radius-m" [class.ux4g-bg-neutral-elevated]="t.role === 'USER'" [class.ux4g-border]="t.role !== 'USER'">
                <p class="ux4g-label-s-strong">{{ t.role === 'USER' ? 'You' : 'FlowForge' }}{{ t.version ? ' · version ' + t.version : '' }}</p>
                <p class="ux4g-body-s-default">{{ t.text }}</p>
              </li>
            }
          </ul>
        }

        @if (locked(); as reason) {
          <ff-alert kind="info" title="Changes are paused">{{ reason }}</ff-alert>
        } @else {
          <form (submit)="send($event)" novalidate class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
            @if (error()) { <ff-alert kind="error" title="Not changed">{{ error() }}</ff-alert> }
            <ff-textarea #field fieldId="chat" label="What should change?" [(value)]="text" [max]="2000" [rows]="3"
              [disabled]="busy()" [placeholder]="examples[0]" help="Name the step, who does it, the time limit or the rule."
              [lang]="language() === 'gu' ? 'gu' : null" />
            <div class="ux4g-d-flex ux4g-ai-center ux4g-gap-m ux4g-flex-wrap">
              <select aria-label="Language of your request" class="ux4g-form-select ux4g-form-select-m" [value]="language()"
                (change)="language.set($any($event.target).value)" [disabled]="busy()">
                <option value="en">English</option>
                <option value="gu">ગુજરાતી</option>
              </select>
              <button type="submit" class="ux4g-btn ux4g-btn-primary ux4g-btn-m" [disabled]="busy()">
                <span class="ux4g-icon-outlined" aria-hidden="true">send</span>Make change
              </button>
              @for (x of examples; track x) {
                <button type="button" class="ux4g-btn ux4g-btn-text-primary ux4g-btn-s" [disabled]="busy()" (click)="text.set(x)">
                  “{{ x.length > 34 ? x.slice(0, 34) + '…' : x }}”
                </button>
              }
              @if (busy()) { <ff-busy text="Updating the workflow, about 10 seconds…" /> }
            </div>
          </form>
        }
      </div>
    </section>
  `,
})
export class ChatPanelComponent {
  readonly v = input.required<VersionView>();
  readonly locked = input<string | null>(null);
  readonly changed = output<VersionView>();
  protected readonly examples = EXAMPLES;
  protected readonly text = signal('');
  protected readonly language = signal<'en' | 'gu'>('en');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly turns = signal<Turn[]>([]);
  private readonly field = viewChild<TextareaComponent>('field');

  constructor() {
    effect(() => {
      const v = this.v();
      getConversation(v.processKey).then((t) => this.turns.set(t.slice(-6))).catch(() => this.turns.set([]));
    });
  }

  protected async send(e: Event) {
    e.preventDefault();
    if (this.text().trim().length < 3) {
      this.error.set('Write what to change, for example one of the suggestions.');
      this.field()?.focus();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      this.changed.emit(await refine(this.v().processKey, this.text().trim(), this.language()));
      this.text.set('');
    } catch (err) {
      this.error.set(errorText(err, 'The change could not be made. Your text is kept; try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
