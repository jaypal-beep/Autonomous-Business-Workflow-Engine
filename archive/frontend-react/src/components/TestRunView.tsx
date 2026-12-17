import type { TestRun } from '../api';
import { fmtDateTime } from '../api';
import { ContextAlert } from './ContextAlert';

const show = (v: unknown) => (typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));

/** Result of a test run: one row per case, with the path the application took. */
export function TestRunView({ run }: { run: TestRun | null }) {
  if (!run) {
    return <ContextAlert kind="info" title="Not tested yet">Run a test to send sample applications through every route of this workflow.</ContextAlert>;
  }
  const passed = run.status === 'PASSED';
  return (
    <div className="ux4g-d-flex ux4g-flex-column ux4g-gap-y-m">
      <ContextAlert kind={passed ? 'success' : 'error'} title={passed ? 'Test passed' : 'Test failed'}>
        {`${run.cases.length} sample applications, ${run.stepsCovered} of ${run.stepsTotal} steps reached. `}
        {run.notReached.length > 0 && `Never reached: ${run.notReached.join(', ')}. `}
        {`Run by ${run.ranBy}, ${fmtDateTime(run.ranAt)}.`}
      </ContextAlert>
      <div className="ux4g-table-responsive ux4g-table-rounded">
        <table className="ux4g-table ux4g-table-m">
          <caption className="ux4g-sr-only">Sample applications and the route each one took</caption>
          <thead><tr><th>Sample</th><th>Values</th><th>Route</th><th>Result</th></tr></thead>
          <tbody>
            {run.cases.map((c) => (
              <tr key={c.name}>
                <td>{c.name}</td>
                <td>{Object.entries(c.variables).map(([k, val]) => `${k}: ${show(val)}`).join(', ') || '-'}</td>
                <td>{c.path.map((p) => p.name).join(' → ')}{c.endedAt ? ` → ${c.endedAt}` : ''}</td>
                <td>
                  <span className={`${c.passed ? 'ux4g-tag-outline-success' : 'ux4g-tag-filled-error'} ux4g-tag-s`}>
                    <i className="ux4g-icon-outlined" aria-hidden="true">{c.passed ? 'check_circle' : 'error'}</i>
                    {c.passed ? 'Finished' : 'Stuck'}
                  </span>
                  {!c.passed && <p className="ux4g-body-s-default">{c.message}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
