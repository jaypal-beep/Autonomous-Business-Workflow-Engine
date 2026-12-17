import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { generate } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { BreadcrumbComponent } from '../shared/breadcrumb.component';
import { IconComponent } from '../shared/icon.component';
import { errorText } from '../shared/loading.component';
import { MagneticDirective, SpotlightDirective } from '../shared/motion';
import { TextareaComponent } from '../shared/textarea.component';

const MAX = 8000;
const EXAMPLES = [
  { title: 'Trade licence', icon: 'building', text: 'Trade licence: the applicant applies online with shop details, shop area and documents. '
    + 'The clerk checks the documents within 2 days; if incomplete, the application goes back to the applicant. '
    + 'The health inspector inspects the site within 3 days. If the shop is over 500 sq ft, the fire officer gives a Fire NOC within 5 days. '
    + 'The section officer approves the licence and fee within 2 days.' },
  { title: 'Birth certificate', icon: 'user', text: 'Birth certificate: the parent applies with the hospital record. The registrar clerk verifies the record within 1 day. '
    + 'If the birth was registered more than 21 days late, the sub-registrar must approve within 3 days. The registrar issues the certificate within 1 day.' },
  { title: 'Building permission', icon: 'flame', text: 'Building permission: the architect applies with plans. The town planning clerk checks completeness within 2 days. '
    + 'The junior engineer inspects the site within 5 days. For buildings above 15 metres the fire officer reviews within 7 days. The city engineer approves within 3 days.' },
];
const TIPS = [
  { icon: 'users', text: 'Who does each step: applicant, clerk, inspector, officer.' },
  { icon: 'clock', text: 'Time limits: "within 2 days".' },
  { icon: 'flows', text: 'Rules: "if the shop is over 500 sq ft…".' },
  { icon: 'undo', text: 'What happens when something is missing.' },
];
const LINES = ['Reading your description…', 'Finding the roles…', 'Working out the order of steps…', 'Adding rules and time limits…',
  'Checking every path can finish…', 'Drawing the process map…', 'Almost there…'];

@Component({
  standalone: true,
  selector: 'ff-new-workflow',
  imports: [AlertComponent, BreadcrumbComponent, IconComponent, MagneticDirective, SpotlightDirective, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }
    @media (max-width: 1100px) { .layout { grid-template-columns: minmax(0, 1fr); } }
    .ex { display: flex; gap: 12px; align-items: center; padding: 12px; border-radius: 14px; border: 1px solid var(--line); background: var(--panel-2); text-align: left; width: 100%;
      transition: transform .35s var(--spring), border-color .3s, background .3s; }
    .ex:hover { transform: translateX(4px); border-color: var(--saffron); background: var(--glow-saffron); }
    .ex .ic { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; background: rgba(255,154,60,.14); color: var(--saffron-2); flex: none; }
    .tip { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; color: var(--muted); }
    .tip ff-icon { color: var(--violet-2); margin-top: 2px; }
  `,
  template: `
    <div class="stack">
      <div class="reveal"><ff-breadcrumb [items]="[{ label: 'Workflows', link: '/workflows' }, { label: 'Forge a workflow' }]" /></div>
      @if (!session.loaded()) {
        <span></span>
      } @else if (!session.isOwner()) {
        <ff-alert kind="info" title="Only process owners can create workflows">Ask your administrator for the Process Owner role.</ff-alert>
      } @else {
        <div class="reveal" style="--i:1">
          <h1 class="h1">Describe it. <span class="grad">We'll forge it.</span></h1>
        </div>

        @if (error()) { <ff-alert kind="error" title="The workflow couldn't be drafted">{{ error() }}</ff-alert> }

        <div class="layout">
          <form (submit)="submit($event)" novalidate class="card card-pad stack reveal" style="--i:2;--gap:16px" ffSpotlight>
            <div class="row spread">
              <span class="small muted">Language of your description</span>
              <div class="segmented" role="group" aria-label="Language of your description">
                <button type="button" [attr.aria-pressed]="language() === 'en'" (click)="language.set('en')">English</button>
                <button type="button" lang="gu" [attr.aria-pressed]="language() === 'gu'" (click)="language.set('gu')">ગુજરાતી</button>
              </div>
            </div>
            <ff-textarea #field fieldId="description" label="Process description" [(value)]="text" [max]="max" [rows]="11"
              [disabled]="busy()" placeholder="For example: The applicant applies online with documents. The clerk checks them within 2 days…"
              [lang]="language() === 'gu' ? 'gu' : null" [error]="invalid() ? 'Describe the process in at least a sentence.' : null"
              help="Mention roles, time limits, and what happens when something is missing." />
            <div class="row">
              <button type="submit" class="btn btn-primary" ffMagnetic [disabled]="busy()"><ff-icon name="sparkle" />Forge workflow<ff-icon class="nudge" name="arrow" /></button>
              <span class="small dim">About 10 seconds. You can change everything afterwards.</span>
            </div>
          </form>

          <aside class="stack reveal" style="--i:3;--gap:16px">
            <section class="card card-pad stack" style="--gap:10px" ffSpotlight aria-labelledby="ex-title">
              <h2 id="ex-title" class="h3">Start from an example</h2>
              @for (x of examples; track x.title) {
                <button type="button" class="ex" (click)="use(x.text)" [disabled]="busy()">
                  <span class="ic"><ff-icon [name]="x.icon" /></span><span class="grow"><b>{{ x.title }}</b><br /><span class="tiny dim">Fill in this example</span></span><ff-icon name="chevron" />
                </button>
              }
            </section>
            <section class="card card-pad stack" style="--gap:12px" ffSpotlight aria-labelledby="tip-title">
              <h2 id="tip-title" class="h3">What to mention</h2>
              @for (t of tips; track t.text) { <p class="tip"><ff-icon [name]="t.icon" [size]="16" />{{ t.text }}</p> }
            </section>
          </aside>
        </div>
      }
    </div>

    @if (busy()) {
      <div class="forging fixed" role="status" aria-live="polite">
        <div><div class="forge-orb"><span></span></div><p>Forging your workflow</p><small>{{ line() }}</small></div>
      </div>
    }
  `,
})
export class NewWorkflowComponent implements OnDestroy {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly max = MAX;
  protected readonly examples = EXAMPLES;
  protected readonly tips = TIPS;
  protected readonly text = signal('');
  protected readonly language = signal<'en' | 'gu'>('en');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly line = signal(LINES[0]);
  private readonly touched = signal(false);
  protected readonly invalid = computed(() => this.touched() && this.text().trim().length < 10);
  private readonly field = viewChild<TextareaComponent>('field');
  private timer: ReturnType<typeof setInterval> | undefined;

  protected use(t: string) { this.text.set(t); this.language.set('en'); this.field()?.focus(); }

  constructor() {
    const n = Number(new URLSearchParams(location.hash.split('?')[1] ?? '').get('example'));
    if (Number.isInteger(n) && EXAMPLES[n]) this.text.set(EXAMPLES[n].text);
  }

  protected async submit(e: Event) {
    e.preventDefault();
    this.touched.set(true);
    if (this.invalid()) { this.field()?.focus(); return; }
    this.busy.set(true);
    this.error.set(null);
    let i = 0;
    this.line.set(LINES[0]);
    this.timer = setInterval(() => this.line.set(LINES[Math.min(++i, LINES.length - 1)]), 1500);
    try {
      const v = await generate(this.text().trim(), this.language());
      this.session.created.set(v);
      await this.router.navigate(['/w', v.processKey]);
      this.session.show({ title: `${v.processName} forged`, text: `${v.model.steps.length} steps, version ${v.version}. Review the map, then run a test.` });
    } catch (err) {
      this.error.set(errorText(err, 'Something went wrong. Your text is kept; try again.'));
    } finally {
      clearInterval(this.timer);
      this.busy.set(false);
    }
  }

  ngOnDestroy() { clearInterval(this.timer); }
}
