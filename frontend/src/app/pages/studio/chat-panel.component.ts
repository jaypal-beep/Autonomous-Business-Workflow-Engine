import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, signal, viewChild } from '@angular/core';
import { getConversation, refine, type Turn, type VersionView } from '../../core/api';
import { AlertComponent } from '../../shared/alert.component';
import { IconComponent } from '../../shared/icon.component';
import { errorText } from '../../shared/loading.component';
import { SpotlightDirective } from '../../shared/motion';

const EXAMPLES = ['Give the clerk 1 day instead of 2', 'Add a fee payment step for the applicant', 'અરજદારને દરેક પગલે SMS મોકલો'];

/** Forge AI: change the workflow by chat (FR-005). Each request makes a new, re-checked version. */
@Component({
  standalone: true,
  selector: 'ff-chat-panel',
  imports: [AlertComponent, IconComponent, SpotlightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* Full-height column that stays in view: viewport minus the 72px top bar and the gaps above and below. */
    :host { display: block; position: sticky; top: 92px; height: calc(100vh - 112px); min-height: 520px; }
    .card { display: flex; flex-direction: column; height: 100%; }
    @media (max-width: 1180px) { :host { position: static; height: 640px; } }
    .card-head { padding: 16px 18px; border-bottom: 1px solid var(--line); gap: 12px; }
    .orb { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; color: #fff; flex: none;
      background: linear-gradient(140deg, #ff9f5a, #ff6fa8 55%, #8b6cff); }
    .lang { margin-left: auto; }
    .msgs { flex: 1; padding: 18px; display: flex; flex-direction: column; gap: 12px; overflow: auto; min-height: 160px; list-style: none; margin: 0; }
    .msg { max-width: 88%; padding: 10px 14px; border-radius: 16px; font-size: 13px; line-height: 1.5; animation: ff-pop .5s var(--spring); }
    .msg.me { align-self: flex-end; background: var(--ink); color: var(--ink-text); border-bottom-right-radius: 5px; }
    .msg.me small { color: inherit; opacity: .6; }
    .msg.ai { align-self: flex-start; background: var(--panel-2); border: 1px solid var(--line); border-bottom-left-radius: 5px; }
    .msg small { display: block; color: var(--dim); font-size: 11px; margin-bottom: 2px; }
    .typing { display: inline-flex; gap: 4px; padding: 4px 0; }
    .typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--violet-2); animation: ff-bounce 1s infinite; }
    .typing i:nth-child(2) { animation-delay: .15s; } .typing i:nth-child(3) { animation-delay: .3s; }
    @keyframes ff-bounce { 40% { transform: translateY(-5px); opacity: .5; } }
    .suggest { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px 10px; border-top: 1px solid var(--line); }
    .sg-h { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); padding: 0 6px 4px; }
    .sg-ic { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; flex: none; color: #7a5cff; background: rgba(122,92,255,.1); }
    .sg-t { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sg-go { color: var(--dim); opacity: 0; transform: translateX(-4px); transition: opacity .2s, transform .25s var(--spring); }
    .suggest button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px 8px 6px 6px; border-radius: 12px; font: 500 12.5px var(--f-body); border: 1px solid transparent; color: var(--text); background: transparent; text-align: left; cursor: pointer;
      transition: all .3s var(--spring); }
    .suggest button:hover:not([disabled]) { background: var(--panel-2); border-color: var(--line); }
    .suggest button:hover .sg-go { opacity: 1; transform: none; }
    .suggest button[disabled] { opacity: .5; cursor: default; }
    form { margin: 0 14px 14px; }
    .ring { border-radius: 16px; border: 1px solid var(--line-2); background: var(--panel); transition: border-color .25s, box-shadow .25s; }
    .ring:focus-within { border-color: var(--text); box-shadow: 0 0 0 4px var(--panel-3); }
    .box { display: flex; align-items: flex-end; gap: 8px; padding: 6px 6px 6px 14px; border-radius: 15px; }
    textarea { flex: 1; background: none; border: 0; color: var(--text); outline: none; resize: none; padding: 8px 0; min-height: 40px; max-height: 140px; line-height: 1.5; }
    textarea::placeholder { color: var(--dim); }
    .send { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; flex: none; border: 0; cursor: pointer; color: var(--ink-text); background: var(--ink);
      transition: transform .35s var(--spring); }
    .send:hover { transform: translateX(2px); }
    .send[disabled] { opacity: .5; }
  `,
  template: `
    <section class="card" aria-labelledby="chat-title" ffSpotlight>
      <div class="card-head">
        <span class="orb"><ff-icon name="ai" /></span>
        <div><h2 id="chat-title" class="h3">Forge AI</h2></div>
        <div class="segmented lang" role="group" aria-label="Language of your request">
          <button type="button" [attr.aria-pressed]="language() === 'en'" (click)="language.set('en')">EN</button>
          <button type="button" lang="gu" [attr.aria-pressed]="language() === 'gu'" (click)="language.set('gu')">ગુજરાતી</button>
        </div>
      </div>

      <ul #list class="msgs" aria-label="Conversation" aria-live="polite">
        @for (t of turns(); track $index) {
          <li class="msg" [class.me]="t.role === 'USER'" [class.ai]="t.role !== 'USER'">
            <small>{{ t.role === 'USER' ? 'You' : 'Forge AI' }}{{ t.version ? ' · v' + t.version : '' }}</small>{{ t.text }}
          </li>
        } @empty {
          <li class="small muted" style="text-align:center;padding:20px 8px">Ask for a change in plain words. Each change makes a new version that is checked again; you can always go back.</li>
        }
        @if (busy()) { <li class="msg ai" role="status"><span class="sr-only">Forge AI is working</span><span class="typing" aria-hidden="true"><i></i><i></i><i></i></span></li> }
      </ul>

      @if (locked(); as reason) {
        <div style="padding:0 14px 14px"><ff-alert kind="info" title="Changes are paused">{{ reason }}</ff-alert></div>
      } @else {
        <div class="suggest">
          <span class="sg-h">Try asking</span>
          @for (x of examples; track x) {
            <button type="button" [disabled]="busy()" (click)="text.set(x); field.focus()" [attr.lang]="isGu(x) ? 'gu' : null">
              <span class="sg-ic"><ff-icon name="sparkle" [size]="13" /></span><span class="sg-t">{{ x }}</span><ff-icon class="sg-go" name="arrow" [size]="14" />
            </button>
          }
        </div>
        <form (submit)="send($event)" novalidate>
          @if (error()) { <div style="margin-bottom:10px"><ff-alert kind="error" title="Not changed">{{ error() }}</ff-alert></div> }
          <div class="ring"><div class="box">
            <label for="chat" class="sr-only">What should change?</label>
            <textarea #field id="chat" rows="1" maxlength="2000" [value]="text()" (input)="text.set(field.value)" (keydown.enter)="enter($event)"
              placeholder="Ask Forge AI to change the workflow…" [disabled]="busy()" [attr.lang]="language() === 'gu' ? 'gu' : null"></textarea>
            <button type="submit" class="send" aria-label="Send" [disabled]="busy()"><ff-icon name="send" [size]="17" /></button>
          </div></div>
        </form>
      }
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
  protected readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');
  private readonly list = viewChild.required<ElementRef<HTMLUListElement>>('list');

  constructor() {
    effect(() => {
      const v = this.v();
      getConversation(v.processKey).then((t) => { this.turns.set(t.slice(-8)); this.scroll(); }).catch(() => this.turns.set([]));
    }, { allowSignalWrites: true });
  }

  protected isGu(x: string) { return /[઀-૿]/.test(x); }

  private scroll() { queueMicrotask(() => { const l = this.list().nativeElement; l.scrollTop = l.scrollHeight; }); }

  protected enter(e: Event) {
    const k = e as KeyboardEvent;
    if (k.shiftKey) return;
    k.preventDefault();
    this.send(k);
  }

  protected async send(e: Event) {
    e.preventDefault();
    const message = this.text().trim();
    if (message.length < 3) {
      this.error.set('Write what to change, for example one of the suggestions.');
      this.field().nativeElement.focus();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.turns.update((t) => [...t, { role: 'USER', text: message, version: null, at: new Date().toISOString() }]);
    this.scroll();
    try {
      const v = await refine(this.v().processKey, message, this.language());
      this.text.set('');
      this.changed.emit(v);
    } catch (err) {
      this.turns.update((t) => t.slice(0, -1));
      this.error.set(errorText(err, 'The change could not be made. Your text is kept; try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
