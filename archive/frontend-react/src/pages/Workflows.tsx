import { useEffect, useState } from 'react';
import { getStatus, listProcesses, type ProcessRow, type Status } from '../api';
import { StatusTag } from '../components/StatusTag';

const COMPONENT_LABEL: Record<string, string> = { database: 'Database', workflowEngine: 'Workflow engine', aiService: 'AI assistant' };

export function Workflows({ canCreate }: { canCreate: boolean }) {
  const [rows, setRows] = useState<ProcessRow[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    listProcesses().then(setRows).catch(() => setRows([]));
    getStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  const newButton = canCreate && (
    <a href="#/new" className="ux4g-btn ux4g-btn-primary ux4g-btn-m">
      <span className="ux4g-icon-outlined" aria-hidden="true">add</span>
      New workflow
    </a>
  );

  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <div className="ux4g-d-flex ux4g-jc-between ux4g-ai-center ux4g-flex-wrap ux4g-gap-m">
        <div>
          <h1 className="ux4g-heading-l-strong">Workflows</h1>
          <p className="ux4g-body-m-default ux4g-text-neutral-secondary">
            Describe a service in English or Gujarati. FlowForge drafts the workflow, checks it, and keeps every version.
          </p>
        </div>
        {newButton}
      </div>

      {rows === null ? (
        <div className="ux4g-d-flex ux4g-jc-center ux4g-p-xl" role="status">
          <i className="ux4g-spinner-primary-split ux4g-spinner-m" aria-hidden="true"></i>
          <span className="ux4g-sr-only">Loading workflows</span>
        </div>
      ) : rows.length === 0 ? (
        <div className="ux4g-empty-state">
          <span className="ux4g-icon-outlined ux4g-empty-state-icon ux4g-text-primary" aria-hidden="true">account_tree</span>
          <div className="ux4g-empty-state-content">
            <h2 className="ux4g-title-l-strong">Start your first workflow</h2>
            <p className="ux4g-body-m-default">Write how the service works today. You'll see a diagram and checks in about 10 seconds.</p>
          </div>
          {newButton}
        </div>
      ) : (
        <div className="ux4g-table-responsive ux4g-table-rounded">
          <table className="ux4g-table ux4g-table-m">
            <thead>
              <tr><th>Workflow</th><th>Version</th><th>Status</th><th>Last changed</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td><a className="ux4g-text-link-m" href={`#/w/${r.key}`}>{r.name}</a></td>
                  <td>v{r.latest_version ?? '-'}</td>
                  <td><StatusTag status={r.status} /></td>
                  <td>{new Date(r.updated_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="sys-status" className="ux4g-card ux4g-card-outline">
        <div className="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
          <h2 id="sys-status" className="ux4g-title-s-strong">System status</h2>
          {status ? (
            <ul className="ux4g-d-flex ux4g-flex-wrap ux4g-gap-x-s ux4g-gap-y-xs">
              {Object.entries(COMPONENT_LABEL).map(([k, label]) => {
                const up = status[k] === 'UP';
                return (
                  <li key={k}>
                    <span className={`${up ? 'ux4g-tag-outline-success' : 'ux4g-tag-outline-error'} ux4g-tag-s`}>
                      <i className="ux4g-icon-outlined" aria-hidden="true">{up ? 'check_circle' : 'error'}</i>
                      {label}: {up ? 'working' : 'not reachable'}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="ux4g-body-s-default ux4g-text-neutral-secondary">Status is not available right now.</p>}
        </div>
      </section>
    </div>
  );
}
