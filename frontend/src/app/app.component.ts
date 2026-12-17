import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NavbarComponent } from './shared/navbar.component';

@Component({
  standalone: true,
  selector: 'ff-root',
  imports: [RouterOutlet, NavbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a href="#main" class="ff-skip-link ux4g-btn ux4g-btn-primary ux4g-btn-s" (click)="skip($event)">Skip to content</a>
    <ff-navbar />
    <main id="main" tabindex="-1" class="ux4g-container ux4g-py-s">
      <div class="ux4g-pt-l ux4g-pb-l"><router-outlet /></div>
    </main>
  `,
})
export class AppComponent {
  /** With hash routing, "#main" would be read as a route, so move focus in code. */
  protected skip(e: Event) {
    e.preventDefault();
    document.getElementById('main')?.focus();
  }
}
