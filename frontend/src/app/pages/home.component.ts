import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Session } from '../core/session';
import { LoadingComponent } from '../shared/loading.component';

/** Role-based landing: staff start at Workflows; applicants and officers at Services and their tasks. */
@Component({
  standalone: true,
  selector: 'ff-home',
  imports: [LoadingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ff-loading label="Opening FlowForge" />`,
})
export class HomeComponent {
  constructor() {
    const session = inject(Session);
    const router = inject(Router);
    effect(() => {
      if (!session.loaded()) return;
      const me = session.me();
      const target = session.isStaff() ? '/workflows' : (me?.groups.some((g) => g !== 'APPLICANT') ? '/tasks' : '/services');
      router.navigateByUrl(target, { replaceUrl: true });
    });
  }
}
