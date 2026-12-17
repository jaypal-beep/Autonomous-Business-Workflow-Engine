import { useEffect, useRef } from 'react';
import { keycloak } from '../auth';
import type { Me } from '../api';
import { currentMode, toggleMode } from '../theme-mode';

const ROLE_LABEL: Record<string, string> = {
  PROCESS_OWNER: 'Process Owner', APPROVER: 'Approver', PARTICIPANT: 'Participant', ADMIN: 'Administrator', AUDITOR: 'Auditor',
};
const LINKS = [
  { href: '#/', label: 'Workflows' },
  { href: '#/approvals', label: 'Approvals' },
  { href: '#/tasks', label: 'My tasks' },
];

function toggleTheme(onChange: () => void) {
  toggleMode();
  onChange();
}

// Structure per UX4G Navbar contract (container › wrap › brand · desktop · mobile).
export function Navbar({ me, route, onThemeChange }: { me: Me | null; route: string; onThemeChange: () => void }) {
  const roles = me?.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ');
  const signOut = () => keycloak.logout({ redirectUri: window.location.origin });
  const isDark = currentMode() === 'dark';
  const menuButton = useRef<HTMLButtonElement>(null);
  // Hash navigation doesn't reload the page: close the mobile menu through the runtime's own toggle.
  useEffect(() => {
    if (menuButton.current?.getAttribute('aria-expanded') === 'true') menuButton.current.click();
  }, [route]);
  return (
    <nav className="ux4g-navbar" aria-label="Main">
      <div className="ux4g-container">
        <div className="ux4g-navbar-wrap">
          <a href="#/" className="ux4g-d-flex ux4g-ai-center ux4g-gap-x-s ux4g-text-neutral-primary">
            <img src="/favicon.svg" alt="" width={40} height={40} className="ux4g-radius-s" />
            <span className="ux4g-d-flex ux4g-flex-column">
              <span className="ux4g-label-m-strong">FlowForge</span>
              <span className="ux4g-body-xs-default">Workflow engine · વર્કફ્લો</span>
            </span>
          </a>

          <div className="ux4g-navbar-desktop">
            <div className="ux4g-d-flex ux4g-ai-center ux4g-gap-x-l">
              <ul className="ux4g-navbar-links">
                {LINKS.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="ux4g-text-link-s" aria-current={route === l.href.slice(1) ? 'page' : undefined}>{l.label}</a>
                  </li>
                ))}
              </ul>
              <div className="ux4g-navbar-right ux4g-d-flex ux4g-ai-center ux4g-gap-x-s">
                {me && <span className="ux4g-body-s-default ux4g-text-neutral-secondary">{me.name !== 'null' ? me.name : me.username} · {roles}</span>}
                <button type="button" className="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m"
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => toggleTheme(onThemeChange)}>
                  <span className="ux4g-icon-outlined" aria-hidden="true">{isDark ? 'light_mode' : 'dark_mode'}</span>
                </button>
                <button type="button" className="ux4g-btn ux4g-btn-outline-primary ux4g-btn-s" onClick={signOut}>Sign out</button>
              </div>
            </div>
          </div>

          <div className="ux4g-navbar-mobile">
            <div className="ux4g-relative ux4g-d-flex ux4g-flex-column ux4g-gap-y-2xs">
              <div className="ux4g-dropdown ux4g-dropdown-default ux4g-dropdown-overflow">
                <button ref={menuButton} aria-label="Open menu" className="ux4g-dropdown-control ux4g-btn-outline-primary" type="button" data-ux-toggle="dropdown">
                  <span className="ux4g-icon-outlined" aria-hidden="true">menu</span>
                </button>
                <div className="ux4g-dropdown-menu" role="menu">
                  <ul className="ux4g-list ux4g-list-default ux4g-list-m">
                    {LINKS.map((l) => (
                      <li key={l.href} className="ux4g-list-item" role="menuitem">
                        {/* The UX4G dropdown runtime cancels default clicks on list rows (it treats them as a selection), so navigate here. */}
                        <a className="ux4g-list-item-row" href={l.href} onClick={() => { window.location.hash = l.href; }}>
                          <span className="ux4g-list-item-start"><span>{l.label}</span></span>
                        </a>
                      </li>
                    ))}
                    <li className="ux4g-list-item" role="menuitem">
                      <button className="ux4g-list-item-row" type="button" onClick={() => toggleTheme(onThemeChange)}>
                        <span className="ux4g-list-item-start"><span>{isDark ? 'Light theme' : 'Dark theme'}</span></span>
                      </button>
                    </li>
                    <li className="ux4g-list-item" role="menuitem">
                      <button className="ux4g-list-item-row" type="button" onClick={signOut}>
                        <span className="ux4g-list-item-start"><span>Sign out</span></span>
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  );
}
