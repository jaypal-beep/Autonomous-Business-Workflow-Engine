import { useEffect, useRef, useState } from 'react';
import { getConversation, refine, type Turn, type VersionView } from '../api';
import { ContextAlert } from './ContextAlert';
import { Busy, errorText } from './Loading';
import { TextArea } from './TextArea';

const EXAMPLES = ['Add a fire NOC step for shops over 500 sq ft, 3 days, fire officer', 'Give the clerk 1 day instead of 2'];

/** Change the workflow by chat (FR-005). Each request makes a new version; the AI never edits a version in place. */
export function ChatPanel({ v, locked, onChanged }: { v: VersionView; locked: string | null; onChanged: (v: VersionView) => void }) {
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<'en' | 'gu'>('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { getConversation(v.processKey).then(setTurns).catch(() => setTurns([])); }, [v.processKey, v.version]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) { setError('Write what to change, for example one of the suggestions.'); field.current?.focus(); return; }
    setBusy(true);
    setError(null);
    try {
      onChanged(await refine(v.processKey, text.trim(), language));
      setText('');
    } catch (err) {
      setError(errorText(err, 'The change could not be made. Your text is kept; try again.'));
    } finally {
      setBusy(false);
    }
  };

  const recent = turns.slice(-6);
  return (
    <section className="ux4g-card ux4g-card-outline" aria-labelledby="chat-title">
      <div className="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
        <div>
          <h2 id="chat-title" className="ux4g-heading-s-strong">Change with AI</h2>
          <p className="ux4g-body-s-default ux4g-text-neutral-secondary">
            Ask in plain words. Each change makes a new version that is checked again; you can always go back.
          </p>
        </div>

        {recent.length > 0 && (
          <ol className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-xs" aria-label="Recent conversation">
            {recent.map((t, i) => (
              <li key={i} className={`ux4g-p-s ux4g-radius-m ${t.role === 'USER' ? 'ux4g-bg-neutral-elevated' : 'ux4g-border'}`}>
                <p className="ux4g-label-s-strong">{t.role === 'USER' ? 'You' : 'FlowForge'}{t.version ? ` · version ${t.version}` : ''}</p>
                <p className="ux4g-body-s-default">{t.text}</p>
              </li>
            ))}
          </ol>
        )}

        {locked ? <ContextAlert kind="info" title="Changes are paused">{locked}</ContextAlert> : (
          <form onSubmit={send} noValidate className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
            {error && <ContextAlert kind="error" title="Not changed">{error}</ContextAlert>}
            <TextArea ref={field} id="chat" label="What should change?" value={text} onChange={setText} max={2000} rows={3}
              disabled={busy} placeholder={EXAMPLES[0]} help="Name the step, who does it, the time limit or the rule."
              lang={language === 'gu' ? 'gu' : undefined} />
            <div className="ux4g-d-flex ux4g-ai-center ux4g-gap-m ux4g-flex-wrap">
              <select aria-label="Language of your request" className="ux4g-form-select ux4g-form-select-m" value={language}
                onChange={(e) => setLanguage(e.target.value as 'en' | 'gu')} disabled={busy}>
                <option value="en">English</option>
                <option value="gu">ગુજરાતી</option>
              </select>
              <button type="submit" className="ux4g-btn ux4g-btn-primary ux4g-btn-m" disabled={busy}>
                <span className="ux4g-icon-outlined" aria-hidden="true">send</span>Make change
              </button>
              {EXAMPLES.map((x) => (
                <button key={x} type="button" className="ux4g-btn ux4g-btn-text-primary ux4g-btn-s" disabled={busy} onClick={() => setText(x)}>
                  “{x.length > 34 ? `${x.slice(0, 34)}…` : x}”
                </button>
              ))}
              {busy && <Busy text="Updating the workflow, about 10 seconds…" />}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
