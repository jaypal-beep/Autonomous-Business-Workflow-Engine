/**
 * Light/dark mode. The UX4G contract requires `data-theme` on <html>; the shipped 3.4.0 stylesheet
 * switches its dark semantic tokens on `[data-mode=dark]`. Both are set so either rule applies (docs gap, Design.md §8).
 */
export type Mode = 'light' | 'dark';

export function currentMode(): Mode {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyMode(mode: Mode) {
  document.documentElement.dataset.theme = mode;
  document.documentElement.dataset.mode = mode;
}

export function restoreMode() {
  const saved = localStorage.getItem('ff-theme');
  applyMode(saved === 'dark' ? 'dark' : 'light');
}

export function toggleMode(): Mode {
  const next: Mode = currentMode() === 'dark' ? 'light' : 'dark';
  applyMode(next);
  localStorage.setItem('ff-theme', next);
  return next;
}
