import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertComponent } from '../shared/alert.component';

@Component({
  standalone: true,
  selector: 'ff-not-found',
  imports: [AlertComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ff-alert kind="info" title="This page doesn't exist">Go back to the <a routerLink="/" class="ux4g-text-link-m">start page</a>.</ff-alert>`,
})
export class NotFoundComponent {}
