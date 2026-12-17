/** Light/dark theme on <html data-theme>. Light by default; the choice is remembered. */
export type Mode = 'light' | 'dark';

const KEY = 'ff-theme-v2';

export function currentMode(): Mode {
  return document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';
}

export function applyMode(mode: Mode) {
  document.documentElement.dataset['theme'] = mode;
  try { localStorage.setItem(KEY, mode); } catch { /* private mode: not remembered */ }
}

export function restoreMode() {
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
  const mode: Mode = saved === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset['theme'] = mode;
}

/** Switch theme with a circle that grows from (x, y), where the browser supports view transitions. */
export function toggleMode(x: number, y: number): Mode {
  const next: Mode = currentMode() === 'dark' ? 'light' : 'dark';
  const root = document.documentElement;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    applyMode(next);
    return next;
  }
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-vt');
  const vt = doc.startViewTransition(() => applyMode(next));
  vt.ready.then(() => root.animate(
    { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 750, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' },
  )).catch(() => undefined);
  vt.finished.finally(() => root.classList.remove('theme-vt'));
  return next;
}
