import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../shared/icon.component';

@Component({
  standalone: true,
  selector: 'ff-not-found',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card empty reveal">
      <div class="orb"><ff-icon name="search" [size]="26" /></div>
      <h1 class="h1"><span class="grad">404</span></h1>
      <p class="muted">This page doesn't exist.</p>
      <a routerLink="/" class="btn btn-primary btn-sm">Go to the start page</a>
    </div>
  `,
})
export class NotFoundComponent {}
