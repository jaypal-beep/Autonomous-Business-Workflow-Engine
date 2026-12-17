import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  standalone: true,
  selector: 'ff-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-jc-center ux4g-p-xl" role="status">
      <i class="ux4g-spinner-primary-split ux4g-spinner-m" aria-hidden="true"></i>
      <span class="ux4g-sr-only">{{ label() }}</span>
    </div>
  `,
})
export class LoadingComponent {
  readonly label = input('Loading');
}

/** Small inline "working…" line next to a button. */
@Component({
  standalone: true,
  selector: 'ff-busy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ux4g-d-flex ux4g-ai-center ux4g-gap-x-xs', role: 'status' },
  template: `
    <i class="ux4g-spinner-primary-split ux4g-spinner-s" aria-hidden="true"></i>
    <span class="ux4g-body-s-default ux4g-text-neutral-secondary">{{ text() }}</span>
  `,
})
export class BusyComponent {
  readonly text = input.required<string>();
}

export const errorText = (e: unknown, fallback = 'Something went wrong. Please try again.') =>
  e instanceof Error && e.message ? e.message : fallback;
