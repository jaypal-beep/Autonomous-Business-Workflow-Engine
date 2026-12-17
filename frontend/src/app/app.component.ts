import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { Session } from './core/session';
import { IconComponent } from './shared/icon.component';
import { SidebarComponent } from './shared/sidebar.component';
import { TopbarComponent } from './shared/topbar.component';

@Component({
  standalone: true,
  selector: 'ff-root',
  imports: [RouterOutlet, IconComponent, SidebarComponent, TopbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* Standard admin layout: sidebar fixed to the left edge at full height; content area with one gutter size. */
    :host { display: block; min-height: 100vh; --sidebar: 264px; --gutter: 28px; }
    ff-sidebar { position: fixed; inset: 0 auto 0 0; width: var(--sidebar); z-index: 30; }
    .app { min-height: 100vh; }
    main { margin-left: var(--sidebar); padding: 0 var(--gutter) 48px; min-width: 0; outline: none; }
    .scrim { display: none; }
    @media (max-width: 900px) {
      :host { --gutter: 16px; }
      main { margin-left: 0; }
      ff-sidebar { width: min(290px, 84vw); transform: translateX(-105%); transition: transform .45s var(--ease); z-index: 40; }
      ff-sidebar.open { transform: none; box-shadow: var(--shadow-l); }
      .scrim { display: block; position: fixed; inset: 0; z-index: 35; background: rgba(10,12,18,.35); backdrop-filter: blur(3px); }
    }
  `,
  template: `
    <a href="#main" class="skip-link btn btn-primary btn-sm" (click)="skip($event)">Skip to content</a>

    <div class="app">
      <ff-sidebar [class.open]="menuOpen()" [open]="menuOpen()" (closed)="menuOpen.set(false)" />
      @if (menuOpen()) { <div class="scrim" (click)="menuOpen.set(false)" aria-hidden="true"></div> }
      <main id="main" tabindex="-1">
        <ff-topbar (menu)="menuOpen.set(true)" />
        <router-outlet />
      </main>
    </div>

    @if (session.toast(); as t) {
      <div class="toast" [class.bad]="t.bad" role="status" aria-live="polite">
        <span class="tk"><ff-icon [name]="t.bad ? 'error' : 'check'" [size]="16" [stroke]="2.6" /></span>
        <div><b>{{ t.title }}</b>@if (t.text) { <div class="small muted">{{ t.text }}</div> }</div>
      </div>
    }
  `,
})
export class AppComponent {
  protected readonly session = inject(Session);
  protected readonly menuOpen = signal(false);

  constructor() {
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => {
      this.menuOpen.set(false);
      this.session.refreshCounts();
    });
  }

  /** With hash routing, "#main" would be read as a route, so move focus in code. */
  protected skip(e: Event) {
    e.preventDefault();
    document.getElementById('main')?.focus();
  }
}
