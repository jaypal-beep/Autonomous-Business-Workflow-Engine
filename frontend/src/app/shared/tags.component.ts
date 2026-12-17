import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

// Workflow status = colour + icon + label (Design.md §3). Tag markup per UX4G Tags contract.
const STATUS: Record<string, { cls: string; icon: string; label: string }> = {
  DRAFT: { cls: 'ux4g-tag-tonal-neutral', icon: 'edit_note', label: 'Draft' },
  CHECKED: { cls: 'ux4g-tag-outline-info', icon: 'fact_check', label: 'Checked' },
  TESTED: { cls: 'ux4g-tag-outline-success', icon: 'science', label: 'Tested' },
  PENDING_APPROVAL: { cls: 'ux4g-tag-filled-warning', icon: 'hourglass_top', label: 'Pending approval' },
  APPROVED: { cls: 'ux4g-tag-filled-info', icon: 'verified', label: 'Approved' },
  RETURNED: { cls: 'ux4g-tag-filled-error', icon: 'undo', label: 'Returned' },
  LIVE: { cls: 'ux4g-tag-filled-success', icon: 'check_circle', label: 'Live' },
  REPLACED: { cls: 'ux4g-tag-outline-neutral', icon: 'history', label: 'Replaced' },
  RETIRED: { cls: 'ux4g-tag-outline-neutral', icon: 'archive', label: 'Retired' },
};

@Component({
  standalone: true,
  selector: 'ff-status-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "s().cls + ' ux4g-tag-s'" },
  template: `<i class="ux4g-icon-outlined" aria-hidden="true">{{ s().icon }}</i>{{ s().label }}`,
})
export class StatusTagComponent {
  readonly status = input.required<string>();
  protected readonly s = computed(() => STATUS[this.status()] ?? STATUS['DRAFT']);
}

/** "AI draft" marker. UX4G has no tertiary tag variant, so the violet comes from the tertiary icon colour. */
@Component({
  standalone: true,
  selector: 'ff-ai-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ux4g-tag-tonal-neutral ux4g-tag-s' },
  template: `<i class="ux4g-icon-outlined ux4g-text-tertiary" aria-hidden="true">auto_awesome</i>AI draft`,
})
export class AiTagComponent {}

/** Small tag with an explicit look, for results and due dates. */
@Component({
  standalone: true,
  selector: 'ff-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "look() + ' ux4g-tag-s'" },
  template: `<i class="ux4g-icon-outlined" aria-hidden="true">{{ icon() }}</i><ng-content />`,
})
export class TagComponent {
  readonly look = input.required<string>();
  readonly icon = input.required<string>();
}
