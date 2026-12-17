// Workflow status = colour + icon + label (Design.md §3). Tag markup per UX4G Tags contract.
const STATUS: Record<string, { cls: string; icon: string; label: string }> = {
  DRAFT: { cls: 'ux4g-tag-tonal-neutral', icon: 'edit_note', label: 'Draft' },
  CHECKED: { cls: 'ux4g-tag-outline-info', icon: 'fact_check', label: 'Checked' },
  TESTED: { cls: 'ux4g-tag-outline-success', icon: 'science', label: 'Tested' },
  PENDING_APPROVAL: { cls: 'ux4g-tag-filled-warning', icon: 'hourglass_top', label: 'Pending approval' },
  RETURNED: { cls: 'ux4g-tag-filled-error', icon: 'undo', label: 'Returned' },
  LIVE: { cls: 'ux4g-tag-filled-success', icon: 'check_circle', label: 'Live' },
  REPLACED: { cls: 'ux4g-tag-outline-neutral', icon: 'history', label: 'Replaced' },
  RETIRED: { cls: 'ux4g-tag-outline-neutral', icon: 'archive', label: 'Retired' },
};

export function StatusTag({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.DRAFT;
  return (
    <span className={`${s.cls} ux4g-tag-s`}>
      <i className="ux4g-icon-outlined" aria-hidden="true">{s.icon}</i>
      {s.label}
    </span>
  );
}

/** "AI draft" marker. UX4G has no tertiary tag variant, so the violet comes from the tertiary icon colour. */
export function AiTag() {
  return (
    <span className="ux4g-tag-tonal-neutral ux4g-tag-s">
      <i className="ux4g-icon-outlined ux4g-text-tertiary" aria-hidden="true">auto_awesome</i>
      AI draft
    </span>
  );
}
