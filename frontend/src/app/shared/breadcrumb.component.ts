import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export type Crumb = { label: string; link?: string };

@Component({
  standalone: true,
  selector: 'ff-breadcrumb',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Breadcrumb">
      <ol class="crumb" style="list-style:none;padding:0">
        @for (it of items(); track $index) {
          <li class="crumb">
            @if (!$first) { <span aria-hidden="true">/</span> }
            @if (it.link) { <a [routerLink]="it.link">{{ it.label }}</a> } @else { <span aria-current="page">{{ it.label }}</span> }
          </li>
        }
      </ol>
    </nav>
  `,
})
export class BreadcrumbComponent {
  readonly items = input.required<Crumb[]>();
}
