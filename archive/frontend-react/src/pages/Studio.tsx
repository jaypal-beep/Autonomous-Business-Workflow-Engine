import { lazy, Suspense, useEffect, useState } from 'react';
import { getLatest, type VersionView } from '../api';
import { Breadcrumb } from '../components/Breadcrumb';
import { ContextAlert } from '../components/ContextAlert';
import { AiTag, StatusTag } from '../components/StatusTag';

// bpmn-js is large: load it only when a diagram is shown.
const Diagram = lazy(() => import('../components/Diagram').then((m) => ({ default: m.Diagram })));

const LIFECYCLE = ['Draft', 'Checked', 'Tested', 'Approved', 'Live'];
const STAGE: Record<string, number> = { DRAFT: 0, CHECKED: 1, TESTED: 2, PENDING_APPROVAL: 2, RETURNED: 0, LIVE: 4 };
const TYPE_LABEL: Record<string, string> = {
  start: 'Start', end: 'End', userTask: 'Task', serviceTask: 'Automatic', decision: 'Decision',
};
type TabId = 'diagram' | 'steps' | 'checks';

export function Studio({ processKey, initial, themeKey }: { processKey: string; initial: VersionView | null; themeKey: number }) {
  const [v, setV] = useState<VersionView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('diagram');

  useEffect(() => {
    if (initial?.processKey === processKey) return;
    getLatest(processKey).then(setV).catch((e) => setError(e instanceof Error ? e.message : 'Not found'));
  }, [processKey, initial]);

  if (error) return <ContextAlert kind="error" title="This workflow couldn't be opened">{error}</ContextAlert>;
  if (!v) {
    return (
      <div className="ux4g-d-flex ux4g-jc-center ux4g-p-xl" role="status">
        <i className="ux4g-spinner-primary-split ux4g-spinner-m" aria-hidden="true"></i>
        <span className="ux4g-sr-only">Loading workflow</span>
      </div>
    );
  }

  const errors = v.issues.filter((i) => i.severity === 'ERROR');
  const warnings = v.issues.filter((i) => i.severity === 'WARNING');
  const stage = STAGE[v.status] ?? 0;
  const hasGu = v.model.steps.some((s) => s.name_gu);
  const tabs: { id: TabId; label: string }[] = [
    { id: 'diagram', label: 'Diagram' },
    { id: 'steps', label: `Steps (${v.model.steps.length})` },
    { id: 'checks', label: `Checks${v.issues.length ? ` (${v.issues.length})` : ''}` },
  ];
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const n = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length : -1;
    if (n >= 0) { setTab(tabs[n].id); document.getElementById(`tab-${tabs[n].id}`)?.focus(); }
  };

  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <Breadcrumb items={[{ label: 'Workflows', href: '#/' }, { label: v.processName }, { label: `Version ${v.version}` }]} />

      <div className="ux4g-d-flex ux4g-jc-between ux4g-ai-center ux4g-flex-wrap ux4g-gap-m">
        <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-xs">
          <h1 className="ux4g-heading-l-strong">{v.processName}</h1>
          {v.model.name_gu && <p className="ux4g-body-m-default ux4g-text-neutral-secondary" lang="gu">{v.model.name_gu}</p>}
          <div className="ux4g-d-flex ux4g-gap-x-xs ux4g-flex-wrap">
            <StatusTag status={v.status} />
            {v.source === 'llm' && <AiTag />}
          </div>
        </div>
        <div className="ux4g-d-flex ux4g-gap-x-s ux4g-flex-wrap">
          <button type="button" className="ux4g-btn ux4g-btn-outline-primary ux4g-btn-m" aria-disabled="true" aria-describedby="next-build">
            <span className="ux4g-icon-outlined" aria-hidden="true">science</span>Run test
          </button>
          <button type="button" className="ux4g-btn ux4g-btn-primary ux4g-btn-m" aria-disabled="true" aria-describedby="next-build">
            Send for approval
          </button>
          <p id="next-build" className="ux4g-body-xs-default ux4g-text-neutral-secondary ux4g-is-full">Test runs and approval arrive in the next build.</p>
        </div>
      </div>

      <section aria-label="Workflow lifecycle">
        <ul className="ux4g-status-pipeline-stepper ux4g-status-pipeline-horizontal">
          {LIFECYCLE.map((label, i) => (
            <li key={label} className={`ux4g-status-pipeline-step ux4g-status-pipeline-completed${i < stage ? ' ux4g-status-pipeline-done' : ''}${i > stage ? ' ux4g-status-pipeline-step-pending' : ''}`}
              aria-current={i === stage ? 'step' : undefined}>
              <span className={`ux4g-status-pipeline-head-icon${i === stage ? ' ux4g-status-pipeline-head-icon-active' : ''}`}>
                <span className={`ux4g-status-pipeline-head-check${i === stage ? ' ux4g-status-pipeline-head-check-active' : ''}`}>{i + 1}</span>
              </span>
              <span className="ux4g-label-s-default">{label}</span>
            </li>
          ))}
        </ul>
      </section>

      {errors.length > 0
        ? <ContextAlert kind="error" title={`${errors.length} problem${errors.length > 1 ? 's' : ''} to fix before this can be tested`}>Open the Checks tab to see each one.</ContextAlert>
        : <ContextAlert kind="success" title="All checks passed">{warnings.length ? `${warnings.length} suggestion${warnings.length > 1 ? 's' : ''} to review in Checks.` : 'Ready for a test run.'}</ContextAlert>}

      <div className="ux4g-tab ux4g-tab-underline ux4g-tab-m">
        <ul className="ux4g-tab-list" role="tablist" aria-label="Workflow views">
          {tabs.map((t, i) => (
            <li key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1} className={`ux4g-tab-item${tab === t.id ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)} onKeyDown={(e) => onTabKey(e, i)}>
              {t.label}
            </li>
          ))}
        </ul>
      </div>

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'diagram' && (v.bpmnXml
          ? <Suspense fallback={<i className="ux4g-spinner-primary-split ux4g-spinner-m" aria-label="Loading diagram"></i>}><Diagram xml={v.bpmnXml} themeKey={themeKey} /></Suspense>
          : <ContextAlert kind="warning" title="No diagram yet">Fix the problems in Checks and the diagram will be drawn.</ContextAlert>)}

        {tab === 'steps' && (
          <div className="ux4g-table-responsive ux4g-table-rounded">
            <table className="ux4g-table ux4g-table-m">
              <thead><tr><th>Step</th><th>Type</th><th>Who</th><th>Time limit</th>{hasGu && <th lang="gu">ગુજરાતી</th>}</tr></thead>
              <tbody>
                {v.model.steps.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name_en}</td>
                    <td>{TYPE_LABEL[s.type] ?? s.type}</td>
                    <td>{s.role ? s.role.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : '-'}</td>
                    <td>{s.sla_days ? `${s.sla_days} day${s.sla_days > 1 ? 's' : ''}` : '-'}</td>
                    {hasGu && <td lang="gu">{s.name_gu ?? '-'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'checks' && (v.issues.length === 0
          ? <ContextAlert kind="success" title="No problems found">Every step is connected, assigned and has a time limit.</ContextAlert>
          : (
            <ul className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
              {[...errors, ...warnings].map((i, n) => (
                <li key={n}>
                  <ContextAlert kind={i.severity === 'ERROR' ? 'error' : 'warning'} title={i.message}>
                    <span className="ux4g-body-s-default ux4g-text-neutral-secondary">Rule {i.code}{i.elementId ? ` · step ${i.elementId}` : ''}</span>
                  </ContextAlert>
                </li>
              ))}
            </ul>
          ))}
      </div>

      {v.notes.length > 0 && <p className="ux4g-body-s-default ux4g-text-neutral-secondary">{v.notes.join(' ')}</p>}
    </div>
  );
}
