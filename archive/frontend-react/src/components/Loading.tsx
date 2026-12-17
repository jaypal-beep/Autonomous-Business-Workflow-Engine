export function Loading({ label }: { label: string }) {
  return (
    <div className="ux4g-d-flex ux4g-jc-center ux4g-p-xl" role="status">
      <i className="ux4g-spinner-primary-split ux4g-spinner-m" aria-hidden="true"></i>
      <span className="ux4g-sr-only">{label}</span>
    </div>
  );
}

/** Small inline "working…" line next to a button. */
export function Busy({ text }: { text: string }) {
  return (
    <span className="ux4g-d-flex ux4g-ai-center ux4g-gap-x-xs" role="status">
      <i className="ux4g-spinner-primary-split ux4g-spinner-s" aria-hidden="true"></i>
      <span className="ux4g-body-s-default ux4g-text-neutral-secondary">{text}</span>
    </span>
  );
}

export const errorText = (e: unknown, fallback = 'Something went wrong. Please try again.') =>
  e instanceof Error && e.message ? e.message : fallback;
