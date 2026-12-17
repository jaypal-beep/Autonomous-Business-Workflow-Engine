import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

type Kind = 'info' | 'success' | 'warning' | 'error';
const ICON: Record<Kind, string> = { info: 'info', success: 'check_circle', warning: 'warning', error: 'error' };

/**
 * Inline alert. The UX4G Alert contract shows only toast examples; this follows the grid areas in the shipped
 * alert.css (icon · title · message), with the host element as the alert itself. Logged as a docs gap.
 */
@Component({
  standalone: true,
  selector: 'ff-alert',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'cls()', '[attr.role]': "kind() === 'error' ? 'alert' : 'status'" },
  template: `
    <span class="ux4g-icon-outlined ux4g-alert-icon" aria-hidden="true">{{ icon() }}</span>
    <p class="ux4g-alert-title ux4g-label-l-strong">{{ title() }}</p>
    <div class="ux4g-alert-message"><ng-content /></div>
  `,
})
export class AlertComponent {
  readonly kind = input<Kind>('info');
  readonly title = input.required<string>();
  protected readonly icon = computed(() => ICON[this.kind()]);
  protected readonly cls = computed(() => `ux4g-context-alert ux4g-alert-${this.kind()}`);
}
