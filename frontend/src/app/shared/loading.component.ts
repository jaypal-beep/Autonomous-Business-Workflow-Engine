import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Placeholder while a page loads: shimmering blocks in the page's shape. */
@Component({
  standalone: true,
  selector: 'ff-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status', class: 'stack', style: '--gap:14px' },
  template: `
    <span class="sr-only">{{ label() }}</span>
    <div class="skeleton" style="height:22px;width:38%"></div>
    <div class="skeleton" style="height:14px;width:60%"></div>
    <div class="grid-3" aria-hidden="true">
      <div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div>
    </div>
    <div class="skeleton" style="height:220px" aria-hidden="true"></div>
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
  host: { class: 'row small muted', role: 'status' },
  template: `<span class="spinner sm" aria-hidden="true"></span>{{ text() }}`,
})
export class BusyComponent {
  readonly text = input.required<string>();
}

export const errorText = (e: unknown, fallback = 'Something went wrong. Please try again.') =>
  e instanceof Error && e.message ? e.message : fallback;
