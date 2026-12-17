import { useRef, useState } from 'react';
import { decide } from '../api';
import { ContextAlert } from './ContextAlert';
import { errorText } from './Loading';
import { TextArea } from './TextArea';

/** Approve or return a submitted version (maker-checker, FR-007). A return needs a reason. */
export function DecisionForm({ approvalId, onDecided }: { approvalId: number; onDecided: (approved: boolean) => void }) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needReason, setNeedReason] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = `decision-${approvalId}`;

  const send = async (approve: boolean) => {
    if (!approve && !comment.trim()) { setNeedReason(true); field.current?.focus(); return; }
    setBusy(true);
    setError(null);
    try {
      await decide(approvalId, approve ? 'APPROVE' : 'RETURN', comment.trim());
      onDecided(approve);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
      {error && <ContextAlert kind="error" title="Not recorded">{error}</ContextAlert>}
      <TextArea ref={field} id={id} label="Comment" value={comment} onChange={(t) => { setComment(t); setNeedReason(false); }} max={1000}
        rows={2} disabled={busy} help="Optional when approving. When returning, say what needs to change."
        error={needReason ? 'Say what needs to change, so the owner can fix it.' : null} />
      <div className="ux4g-d-flex ux4g-gap-x-s ux4g-flex-wrap">
        <button type="button" className="ux4g-btn ux4g-btn-primary ux4g-btn-m" disabled={busy} onClick={() => send(true)}>
          <span className="ux4g-icon-outlined" aria-hidden="true">verified</span>Approve
        </button>
        <button type="button" className="ux4g-btn ux4g-btn-outline-primary ux4g-btn-m" disabled={busy} onClick={() => send(false)}>
          <span className="ux4g-icon-outlined" aria-hidden="true">undo</span>Return for changes
        </button>
      </div>
    </div>
  );
}
