import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from './icon.component';

type Kind = 'info' | 'success' | 'warning' | 'error';
const LOOK: Record<Kind, { cls: string; icon: string }> = {
  info: { cls: 'alert-info', icon: 'info' },
  success: { cls: 'alert-ok', icon: 'approve' },
  warning: { cls: 'alert-warn', icon: 'warn' },
  error: { cls: 'alert-bad', icon: 'error' },
};

/** Inline message. The host is the alert itself; errors are announced at once (role=alert). */
@Component({
  standalone: true,
  selector: 'ff-alert',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'alert ' + look().cls", '[attr.role]': "kind() === 'error' ? 'alert' : 'status'" },
  template: `
    <ff-icon [name]="look().icon" [size]="20" />
    <div class="grow"><b>{{ title() }}</b><div><ng-content /></div></div>
  `,
})
export class AlertComponent {
  readonly kind = input<Kind>('info');
  readonly title = input.required<string>();
  protected readonly look = computed(() => LOOK[this.kind()]);
}
