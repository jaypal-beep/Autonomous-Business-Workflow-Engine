import { useEffect, useState } from 'react';
import { fmtDateTime, getVersions, restoreVersion, type VersionRow, type VersionView } from '../api';
import { ContextAlert } from './ContextAlert';
import { Loading, errorText } from './Loading';
import { StatusTag } from './StatusTag';

const CAUSE: Record<string, string> = { GENERATE: 'Drafted by AI', CHAT: 'Changed by chat', UNDO: 'Restored', MANUAL: 'Edited', FIX: 'Fixed' };

/** Every version is kept. Restoring copies an old version into a new one, so nothing is ever lost. */
export function HistoryView({ v, canRestore, onRestored }: { v: VersionView; canRestore: boolean; onRestored: (v: VersionView) => void }) {
  const [rows, setRows] = useState<VersionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => { getVersions(v.processKey).then(setRows).catch((e) => setError(errorText(e))); }, [v.processKey, v.version]);

  const restore = async (n: number) => {
    setBusy(n);
    setError(null);
    try { onRestored(await restoreVersion(v.processKey, n)); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  };

  if (!rows) return error ? <ContextAlert kind="error" title="History couldn't be loaded">{error}</ContextAlert> : <Loading label="Loading versions" />;
  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
      {error && <ContextAlert kind="error" title="Not restored">{error}</ContextAlert>}
      <div className="ux4g-table-responsive ux4g-table-rounded">
        <table className="ux4g-table ux4g-table-m">
          <caption className="ux4g-sr-only">Versions of this workflow, newest first</caption>
          <thead><tr><th>Version</th><th>How it was made</th><th>Status</th><th>By</th><th>When</th><th><span className="ux4g-sr-only">Action</span></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.number}>
                <td>{r.number}{r.number === v.version ? ' (current)' : ''}{r.number === v.liveVersion ? ' · live' : ''}</td>
                <td>{CAUSE[r.cause] ?? r.cause}</td>
                <td><StatusTag status={r.status} /></td>
                <td>{r.author}</td>
                <td>{fmtDateTime(r.createdAt)}</td>
                <td>
                  {canRestore && r.number !== v.version && (
                    <button type="button" className="ux4g-btn ux4g-btn-text-primary ux4g-btn-s" disabled={busy !== null} onClick={() => restore(r.number)}>
                      <span className="ux4g-icon-outlined" aria-hidden="true">undo</span>
                      {busy === r.number ? 'Restoring…' : `Restore version ${r.number}`}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
