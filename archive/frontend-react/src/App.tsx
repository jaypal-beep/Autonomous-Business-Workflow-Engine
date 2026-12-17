import { useEffect, useState } from 'react';
import { getMe, type Me, type VersionView } from './api';
import { Navbar } from './components/Navbar';
import { NewWorkflow } from './pages/NewWorkflow';
import { Studio } from './pages/Studio';
import { Workflows } from './pages/Workflows';
import { ContextAlert } from './components/ContextAlert';

const currentRoute = () => window.location.hash.replace(/^#/, '') || '/';

export default function App() {
  const [route, setRoute] = useState(currentRoute());
  const [me, setMe] = useState<Me | null>(null);
  const [created, setCreated] = useState<VersionView | null>(null);
  const [themeKey, setThemeKey] = useState(0);

  useEffect(() => {
    const onHash = () => { setRoute(currentRoute()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    getMe().then(setMe).catch(() => setMe(null));
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const canCreate = me?.roles.includes('PROCESS_OWNER') ?? false;
  const studioKey = route.match(/^\/w\/([A-Za-z][A-Za-z0-9_]{0,63})$/)?.[1];

  let page: React.ReactNode;
  if (route === '/new') {
    page = canCreate
      ? <NewWorkflow onCreated={(v) => { setCreated(v); window.location.hash = `#/w/${v.processKey}`; }} />
      : <ContextAlert kind="info" title="Only process owners can create workflows">Ask your administrator for the Process Owner role.</ContextAlert>;
  } else if (studioKey) {
    page = <Studio processKey={studioKey} initial={created} themeKey={themeKey} />;
  } else if (route === '/') {
    page = <Workflows canCreate={canCreate} />;
  } else {
    page = <ContextAlert kind="info" title="Coming in the next build">Approvals and task inbox are being built now.</ContextAlert>;
  }

  return (
    <>
      <a href="#main" className="ff-skip-link ux4g-btn ux4g-btn-primary ux4g-btn-s">Skip to content</a>
      <Navbar me={me} route={route} onThemeChange={() => setThemeKey((k) => k + 1)} />
      <main id="main" tabIndex={-1} className="ux4g-container ux4g-py-s">
        <div className="ux4g-pt-l ux4g-pb-l">{page}</div>
      </main>
    </>
  );
}
