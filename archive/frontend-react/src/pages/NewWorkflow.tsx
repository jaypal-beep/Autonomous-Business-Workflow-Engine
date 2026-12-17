import { useRef, useState } from 'react';
import { generate, type VersionView } from '../api';
import { Breadcrumb } from '../components/Breadcrumb';
import { ContextAlert } from '../components/ContextAlert';

const MAX = 8000;
const EXAMPLE = 'Trade licence: the applicant applies online with shop details, shop area and documents. '
  + 'The clerk checks the documents within 2 days; if incomplete, the application goes back to the applicant. '
  + 'The health inspector inspects the site within 3 days. The section officer approves the licence and fee.';

export function NewWorkflow({ onCreated }: { onCreated: (v: VersionView) => void }) {
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<'en' | 'gu'>('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const tooShort = text.trim().length < 10;
  const field = useRef<HTMLTextAreaElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (tooShort) { field.current?.focus(); return; }
    setBusy(true);
    setError(null);
    try {
      onCreated(await generate(text.trim(), language));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Your text is kept; try again.');
    } finally {
      setBusy(false);
    }
  };

  const invalid = touched && tooShort;
  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <Breadcrumb items={[{ label: 'Workflows', href: '#/' }, { label: 'New workflow' }]} />
      <div>
        <h1 className="ux4g-heading-l-strong">Describe your process</h1>
        <p className="ux4g-body-m-default ux4g-text-neutral-secondary">
          Write it the way you would explain it to a new officer: who does what, in what order, and what is checked.
        </p>
      </div>

      {error && <ContextAlert kind="error" title="The workflow couldn't be drafted">{error}</ContextAlert>}

      <form onSubmit={submit} noValidate className="ux4g-card ux4g-card-outline">
        <div className="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
          <div className="ux4g-grid ux4g-grid-cols-12 ux4g-gap-m">
            <div className="ux4g-cols-span-12 ux4g-lg-cols-span-4 ux4g-d-flex ux4g-flex-column ux4g-gap-y-2xs">
              <label className="ux4g-label-m-default" htmlFor="language">Language of your description</label>
              <select id="language" className="ux4g-form-select ux4g-form-select-m" value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'gu')}>
                <option value="en">English</option>
                <option value="gu">ગુજરાતી (Gujarati)</option>
              </select>
            </div>
          </div>

          <div className={`ux4g-textarea-container ux4g-textarea-l ${invalid ? 'ux4g-textarea-error' : 'ux4g-textarea-default'}`}>
            <label className="ux4g-label-m-default" htmlFor="description">Process description</label>
            <div className="ux4g-textarea">
              <textarea ref={field} id="description" className="ux4g-textarea-input" rows={9} maxLength={MAX}
                aria-describedby="descriptionHelp" aria-invalid={invalid || undefined}
                placeholder={EXAMPLE} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
              {/* UX4G runtime also writes this counter on input; re-keying keeps React and the runtime in step. */}
              <div key={text.length} className="ux4g-textarea-counter">{`${text.length} / ${MAX}`}</div>
            </div>
            <div className="ux4g-textarea-helper" id="descriptionHelp">
              <div className="ux4g-textarea-helper-left">
                <span className="ux4g-icon-outlined ux4g-textarea-helper-icon" aria-hidden="true">{invalid ? 'error' : 'info'}</span>
                <span className="ux4g-textarea-helper-text">
                  {invalid ? 'Describe the process in at least a sentence.' : 'Mention roles, time limits, and what happens when something is missing.'}
                </span>
              </div>
            </div>
          </div>

          <div className="ux4g-d-flex ux4g-ai-center ux4g-gap-x-m ux4g-flex-wrap">
            <button type="submit" className="ux4g-btn ux4g-btn-primary ux4g-btn-m" disabled={busy}>
              <span className="ux4g-icon-outlined" aria-hidden="true">auto_awesome</span>
              Draft workflow
            </button>
            <button type="button" className="ux4g-btn ux4g-btn-text-primary ux4g-btn-m" disabled={busy} onClick={() => setText(EXAMPLE)}>
              Use the trade licence example
            </button>
            {busy && (
              <span className="ux4g-d-flex ux4g-ai-center ux4g-gap-x-xs" role="status">
                <i className="ux4g-spinner-primary-split ux4g-spinner-s" aria-hidden="true"></i>
                <span className="ux4g-body-s-default ux4g-text-neutral-secondary">Drafting your workflow, about 10 seconds…</span>
              </span>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
