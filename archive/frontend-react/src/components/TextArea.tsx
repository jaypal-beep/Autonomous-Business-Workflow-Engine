import { forwardRef } from 'react';

type Props = {
  id: string; label: string; value: string; onChange: (v: string) => void; max: number;
  rows?: number; help: string; error?: string | null; disabled?: boolean; placeholder?: string; lang?: string;
};

/** UX4G textarea with counter and helper line (same markup as the New workflow form). */
export const TextArea = forwardRef<HTMLTextAreaElement, Props>(function TextArea(
  { id, label, value, onChange, max, rows = 3, help, error, disabled, placeholder, lang }, ref,
) {
  return (
    <div className={`ux4g-textarea-container ux4g-textarea-m ${error ? 'ux4g-textarea-error' : 'ux4g-textarea-default'}`}>
      <label className="ux4g-label-m-default" htmlFor={id}>{label}</label>
      <div className="ux4g-textarea">
        <textarea ref={ref} id={id} className="ux4g-textarea-input" rows={rows} maxLength={max} lang={lang}
          aria-describedby={`${id}-help`} aria-invalid={error ? true : undefined} placeholder={placeholder}
          value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
        {/* The UX4G runtime rewrites this counter on input; re-keying keeps React and the runtime in step. */}
        <div key={value.length} className="ux4g-textarea-counter">{`${value.length} / ${max}`}</div>
      </div>
      <div className="ux4g-textarea-helper" id={`${id}-help`}>
        <div className="ux4g-textarea-helper-left">
          <span className="ux4g-icon-outlined ux4g-textarea-helper-icon" aria-hidden="true">{error ? 'error' : 'info'}</span>
          <span className="ux4g-textarea-helper-text">{error ?? help}</span>
        </div>
      </div>
    </div>
  );
});
