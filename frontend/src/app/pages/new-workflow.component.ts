import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { generate } from '../core/api';
import { Session } from '../core/session';
import { AlertComponent } from '../shared/alert.component';
import { BreadcrumbComponent } from '../shared/breadcrumb.component';
import { BusyComponent, errorText } from '../shared/loading.component';
import { TextareaComponent } from '../shared/textarea.component';

const MAX = 8000;
const EXAMPLE = 'Trade licence: the applicant applies online with shop details, shop area and documents. '
  + 'The clerk checks the documents within 2 days; if incomplete, the application goes back to the applicant. '
  + 'The health inspector inspects the site within 3 days. The section officer approves the licence and fee.';

@Component({
  standalone: true,
  selector: 'ff-new-workflow',
  imports: [AlertComponent, BreadcrumbComponent, BusyComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <ff-breadcrumb [items]="[{ label: 'Workflows', link: '/workflows' }, { label: 'New workflow' }]" />
      @if (!session.loaded()) {
        <span></span>
      } @else if (!session.isOwner()) {
        <ff-alert kind="info" title="Only process owners can create workflows">Ask your administrator for the Process Owner role.</ff-alert>
      } @else {
        <div>
          <h1 class="ux4g-heading-l-strong">Describe your process</h1>
          <p class="ux4g-body-m-default ux4g-text-neutral-secondary">
            Write it the way you would explain it to a new officer: who does what, in what order, and what is checked.
          </p>
        </div>

        @if (error()) { <ff-alert kind="error" title="The workflow couldn't be drafted">{{ error() }}</ff-alert> }

        <form (submit)="submit($event)" novalidate class="ux4g-card ux4g-card-outline">
          <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
            <div class="ux4g-grid ux4g-grid-cols-12 ux4g-gap-xs">
              <div class="ux4g-cols-span-12 ux4g-lg-cols-span-4 ux4g-d-flex ux4g-flex-column ux4g-gap-y-2xs">
                <label class="ux4g-label-m-default" for="language">Language of your description</label>
                <select id="language" class="ux4g-form-select ux4g-form-select-m" [value]="language()"
                  (change)="language.set($any($event.target).value)">
                  <option value="en">English</option>
                  <option value="gu">ગુજરાતી (Gujarati)</option>
                </select>
              </div>
            </div>

            <ff-textarea #field fieldId="description" label="Process description" [(value)]="text" [max]="max" [rows]="9"
              size="ux4g-textarea-l" [disabled]="busy()" [placeholder]="example"
              [lang]="language() === 'gu' ? 'gu' : null"
              [error]="invalid() ? 'Describe the process in at least a sentence.' : null"
              help="Mention roles, time limits, and what happens when something is missing." />

            <div class="ux4g-d-flex ux4g-ai-center ux4g-gap-x-m ux4g-flex-wrap">
              <button type="submit" class="ux4g-btn ux4g-btn-primary ux4g-btn-m" [disabled]="busy()">
                <span class="ux4g-icon-outlined" aria-hidden="true">auto_awesome</span>Draft workflow
              </button>
              <button type="button" class="ux4g-btn ux4g-btn-text-primary ux4g-btn-m" [disabled]="busy()" (click)="text.set(example)">
                Use the trade licence example
              </button>
              @if (busy()) { <ff-busy text="Drafting your workflow, about 10 seconds…" /> }
            </div>
          </div>
        </form>
      }
    </div>
  `,
})
export class NewWorkflowComponent {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly max = MAX;
  protected readonly example = EXAMPLE;
  protected readonly text = signal('');
  protected readonly language = signal<'en' | 'gu'>('en');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly touched = signal(false);
  protected readonly invalid = computed(() => this.touched() && this.text().trim().length < 10);
  private readonly field = viewChild<TextareaComponent>('field');

  protected async submit(e: Event) {
    e.preventDefault();
    this.touched.set(true);
    if (this.invalid()) { this.field()?.focus(); return; }
    this.busy.set(true);
    this.error.set(null);
    try {
      const v = await generate(this.text().trim(), this.language());
      this.session.created.set(v);
      await this.router.navigate(['/w', v.processKey]);
    } catch (err) {
      this.error.set(errorText(err, 'Something went wrong. Your text is kept; try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
