// Inline alert. The UX4G Alert contract shows only toast examples; this structure follows the
// grid areas defined in the shipped alert.css (icon · title · message). Logged as a docs gap.
type Kind = 'info' | 'success' | 'warning' | 'error';
const ICON: Record<Kind, string> = { info: 'info', success: 'check_circle', warning: 'warning', error: 'error' };

export function ContextAlert({ kind, title, children }: { kind: Kind; title: string; children?: React.ReactNode }) {
  return (
    <div className={`ux4g-context-alert ux4g-alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <span className="ux4g-icon-outlined ux4g-alert-icon" aria-hidden="true">{ICON[kind]}</span>
      <p className="ux4g-alert-title ux4g-label-l-strong">{title}</p>
      {children && <div className="ux4g-alert-message">{children}</div>}
    </div>
  );
}
