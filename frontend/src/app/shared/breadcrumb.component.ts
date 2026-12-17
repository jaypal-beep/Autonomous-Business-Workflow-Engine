import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export type Crumb = { label: string; link?: string };

// UX4G Breadcrumb contract: nav › ol.list › li.item › a.link, current page as text with aria-current.
@Component({
  standalone: true,
  selector: 'ff-breadcrumb',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Breadcrumb" class="ux4g-breadcrumb ux4g-breadcrumb-divider">
      <ol class="ux4g-breadcrumb-list ux4g-d-flex ux4g-ai-center ux4g-flex-wrap">
        @for (it of items(); track $index) {
          <li class="ux4g-breadcrumb-item ux4g-d-flex ux4g-ai-center">
            @if (it.link) {
              <a class="ux4g-breadcrumb-link ux4g-d-flex ux4g-ai-center ux4g-gap-x-xs" [routerLink]="it.link">
                @if ($first) { <span class="ux4g-icon-outlined" aria-hidden="true">home</span> }
                {{ it.label }}
              </a>
            } @else {
              <span aria-current="page">{{ it.label }}</span>
            }
          </li>
        }
      </ol>
    </nav>
  `,
})
export class BreadcrumbComponent {
  readonly items = input.required<Crumb[]>();
}
