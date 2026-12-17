import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from './icon.component';

// Workflow status = colour + icon + label, so colour is never the only signal.
const STATUS: Record<string, { cls: string; icon: string; label: string }> = {
  DRAFT: { cls: 'pill-neutral', icon: 'edit', label: 'Draft' },
  CHECKED: { cls: 'pill-info', icon: 'shield', label: 'Checked' },
  TESTED: { cls: 'pill-violet', icon: 'beaker', label: 'Tested' },
  PENDING_APPROVAL: { cls: 'pill-warn', icon: 'clock', label: 'Pending approval' },
  APPROVED: { cls: 'pill-info', icon: 'approve', label: 'Approved' },
  RETURNED: { cls: 'pill-bad', icon: 'undo', label: 'Returned' },
  LIVE: { cls: 'pill-ok', icon: 'bolt', label: 'Live' },
  REPLACED: { cls: 'pill-neutral', icon: 'history', label: 'Replaced' },
  RETIRED: { cls: 'pill-neutral', icon: 'audit', label: 'Retired' },
};

@Component({
  standalone: true,
  selector: 'ff-status-tag',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'pill ' + s().cls" },
  template: `<ff-icon [name]="s().icon" [size]="13" [stroke]="2.2" />{{ s().label }}`,
})
export class StatusTagComponent {
  readonly status = input.required<string>();
  protected readonly s = computed(() => STATUS[this.status()] ?? STATUS['DRAFT']);
}

@Component({
  standalone: true,
  selector: 'ff-ai-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'chip ai' },
  template: `<span class="pulse"></span>Forged by AI`,
})
export class AiTagComponent {}

/** Small pill with an explicit look: ok | warn | bad | info | violet | saffron | neutral. */
@Component({
  standalone: true,
  selector: 'ff-tag',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'pill pill-' + look()" },
  template: `<ff-icon [name]="icon()" [size]="13" [stroke]="2.2" /><ng-content />`,
})
export class TagComponent {
  readonly look = input.required<string>();
  readonly icon = input.required<string>();
}
