import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Stroke icons (24×24, currentColor). Paths only, so no icon font or network request is needed. */
const PATHS: Record<string, string> = {
  overview: 'M3 12h4l3-8 4 16 3-8h4',
  sparkle: 'M12 3l2.5 5.5L20 11l-5.5 2.5L12 19l-2.5-5.5L4 11l5.5-2.5z',
  flows: 'M3 4h7v6H3zM14 14h7v6h-7zM10 7h4a3 3 0 013 3v4',
  approve: 'M9 12l2 2 4-4M12 21a9 9 0 100-18 9 9 0 000 18z',
  tasks: 'M4 4h16v16H4zM8 9h8M8 13h5',
  services: 'M4 10l8-6 8 6v9a1 1 0 01-1 1H5a1 1 0 01-1-1zM9 20v-6h6v6',
  users: 'M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M21.5 20a6.5 6.5 0 00-4-6',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  building: 'M4 21V8l8-5 8 5v13M9 21v-6h6v6M3 21h18',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  ai: 'M12 2l2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6zM19 17l.8 1.7L21.5 19.5l-1.7.8L19 22l-.8-1.7-1.7-.8 1.7-.8z',
  audit: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5',
  bell: 'M6 8a6 6 0 1112 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4',
  sun: 'M12 16.2a4.2 4.2 0 100-8.4 4.2 4.2 0 000 8.4zM12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6',
  moon: 'M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  play: 'M7 5l12 7-12 7z',
  send: 'M4 12l16-8-6 16-3-7zM11 13l9-9',
  rocket: 'M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M14 4c3-1 6-1 6-1s0 3-1 6l-6 6-5-5zM9 10H5l3-3h4M14 15v4l3-3v-4',
  check: 'M5 12.5l4.5 4.5L19 7',
  warn: 'M12 3l10 18H2zM12 10v4M12 17.5v.5',
  error: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7.5v5.5M12 16.5v.5',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5.5M12 7.5v.5',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  up: 'M6 15l6-6 6 6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  down: 'M6 9l6 6 6-6',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  chevron: 'M9 6l6 6-6 6',
  zoomIn: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5M11 8v6M8 11h6',
  zoomOut: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5M8 11h6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  history: 'M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8M3 3v5h5M12 7v5l3 2',
  beaker: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 001.3 2h12.4a1.5 1.5 0 001.3-2L14 9V3M7 15h10',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  steps: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  calendar: 'M4 6h16v15H4zM4 10h16M9 3v4M15 3v4',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
  chat: 'M4 5h16v11H9l-5 4z',
  flame: 'M12 21c-4 0-7-3-7-7 0-4 4-6 4-10 2 1 5 4 5 7 1-1 1-2 1-3 2 2 3 4 3 6 0 4-3 7-6 7z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
};

@Component({
  standalone: true,
  selector: 'ff-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', style: 'display:inline-flex;flex:none;line-height:0' },
  template: `<svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    [attr.stroke-width]="stroke()" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="d()" /></svg>`,
})
export class IconComponent {
  readonly name = input.required<string>();
  readonly size = input(18);
  readonly stroke = input(1.8);
  protected readonly d = computed(() => PATHS[this.name()] ?? PATHS['info']);
}
