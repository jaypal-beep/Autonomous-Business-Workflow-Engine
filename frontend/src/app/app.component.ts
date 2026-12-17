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
    /* The whole app sits in one rounded frame on a soft canvas. */
    :host { display: block; padding: 14px; min-height: 100vh; }
    .app { position: relative; display: grid; grid-template-columns: 252px minmax(0, 1fr); gap: 14px; min-height: calc(100vh - 28px);
      padding: 12px; border-radius: 30px; background: var(--frame); border: 1px solid var(--frame-line);
      box-shadow: 0 1px 0 rgba(255,255,255,.6) inset, 0 40px 80px -50px rgba(15,18,30,.35); }
    main { padding: 0 6px 48px 0; min-width: 0; outline: none; }
    .scrim { display: none; }
    @media (max-width: 900px) {
      :host { padding: 0; }
      .app { grid-template-columns: minmax(0, 1fr); border-radius: 0; border: 0; padding: 10px; min-height: 100vh; }
      main { padding: 0 0 40px; }
      ff-sidebar { position: fixed; inset: 10px auto 10px 10px; width: min(290px, 84vw); transform: translateX(-110%); transition: transform .45s var(--ease); z-index: 30; }
      ff-sidebar.open { transform: none; box-shadow: var(--shadow-l); }
      .scrim { display: block; position: fixed; inset: 0; z-index: 25; background: rgba(10,12,18,.35); backdrop-filter: blur(3px); }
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
