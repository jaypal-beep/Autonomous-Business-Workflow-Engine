import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// UX4G: complete CSS bundle + documented runtime (quick-start contract), then the FlowForge theme tokens.
import 'ux4g-web-components/styles.css';
import 'ux4g-web-components/design-system';
import './theme.css';
import './app.css';
import { restoreMode } from './theme-mode';
import App from './App';
import { initAuth } from './auth';

restoreMode();

const root = createRoot(document.getElementById('root')!);
const Boot = ({ text }: { text: string }) => (
  <div className="ux4g-d-flex ux4g-flex-column ux4g-ai-center ux4g-gap-y-m ux4g-p-xl" role="status">
    <i className="ux4g-spinner-primary-split ux4g-spinner-l" aria-hidden="true"></i>
    <p className="ux4g-body-m-default ux4g-text-neutral-secondary">{text}</p>
  </div>
);
root.render(<Boot text="Signing you in…" />);

initAuth()
  .then(() => root.render(<StrictMode><App /></StrictMode>))
  .catch(() => root.render(<Boot text="Sign-in service is not reachable. Try again in a minute." />));
