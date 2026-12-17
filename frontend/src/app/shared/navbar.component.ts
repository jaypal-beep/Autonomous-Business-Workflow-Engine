import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { keycloak } from '../core/auth';
import { Session } from '../core/session';

const ROLE_LABEL: Record<string, string> = {
  PROCESS_OWNER: 'Process Owner', APPROVER: 'Approver', PARTICIPANT: 'Participant', ADMIN: 'Administrator', AUDITOR: 'Auditor',
};

// Structure per UX4G Navbar contract (container › wrap › brand · desktop · mobile).
@Component({
  standalone: true,
  selector: 'ff-navbar',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="ux4g-navbar" aria-label="Main">
      <div class="ux4g-container">
        <div class="ux4g-navbar-wrap">
          <a routerLink="/" class="ux4g-d-flex ux4g-ai-center ux4g-gap-x-s ux4g-text-neutral-primary">
            <img src="/favicon.svg" alt="" width="40" height="40" class="ux4g-radius-s" />
            <span class="ux4g-d-flex ux4g-flex-column">
              <span class="ux4g-label-m-strong">FlowForge</span>
              <span class="ux4g-body-xs-default">Workflow engine · વર્કફ્લો</span>
            </span>
          </a>

          <div class="ux4g-navbar-desktop">
            <div class="ux4g-d-flex ux4g-ai-center ux4g-gap-x-l">
              <ul class="ux4g-navbar-links">
                @for (l of links(); track l.link) {
                  <li><a [routerLink]="l.link" routerLinkActive ariaCurrentWhenActive="page" class="ux4g-text-link-s">{{ l.label }}</a></li>
                }
              </ul>
              <div class="ux4g-navbar-right ux4g-d-flex ux4g-ai-center ux4g-gap-x-s">
                @if (session.me(); as me) {
                  <span class="ux4g-body-s-default ux4g-text-neutral-secondary">{{ me.name && me.name !== 'null' ? me.name : me.username }} · {{ roles() }}</span>
                }
                <button type="button" class="ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m"
                  [attr.aria-label]="session.dark() ? 'Switch to light theme' : 'Switch to dark theme'" (click)="session.toggleTheme()">
                  <span class="ux4g-icon-outlined" aria-hidden="true">{{ session.dark() ? 'light_mode' : 'dark_mode' }}</span>
                </button>
                <button type="button" class="ux4g-btn ux4g-btn-outline-primary ux4g-btn-s" (click)="signOut()">Sign out</button>
              </div>
            </div>
          </div>

          <div class="ux4g-navbar-mobile">
            <div class="ux4g-relative ux4g-d-flex ux4g-flex-column ux4g-gap-y-2xs">
              <div class="ux4g-dropdown ux4g-dropdown-default ux4g-dropdown-overflow">
                <button #menu aria-label="Open menu" class="ux4g-dropdown-control ux4g-btn-outline-primary" type="button" data-ux-toggle="dropdown">
                  <span class="ux4g-icon-outlined" aria-hidden="true">menu</span>
                </button>
                <div class="ux4g-dropdown-menu" role="menu">
                  <ul class="ux4g-list ux4g-list-default ux4g-list-m">
                    @for (l of links(); track l.link) {
                      <li class="ux4g-list-item" role="menuitem">
                        <!-- The UX4G dropdown runtime cancels default clicks on list rows; routerLink navigates in code. -->
                        <a class="ux4g-list-item-row" [routerLink]="l.link">
                          <span class="ux4g-list-item-start"><span>{{ l.label }}</span></span>
                        </a>
                      </li>
                    }
                    <li class="ux4g-list-item" role="menuitem">
                      <button class="ux4g-list-item-row" type="button" (click)="session.toggleTheme()">
                        <span class="ux4g-list-item-start"><span>{{ session.dark() ? 'Light theme' : 'Dark theme' }}</span></span>
                      </button>
                    </li>
                    <li class="ux4g-list-item" role="menuitem">
                      <button class="ux4g-list-item-row" type="button" (click)="signOut()">
                        <span class="ux4g-list-item-start"><span>Sign out</span></span>
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </nav>
  `,
})
export class NavbarComponent {
  protected readonly session = inject(Session);
  private readonly menu = viewChild.required<ElementRef<HTMLButtonElement>>('menu');

  /** Each role sees only the places it can use. */
  protected readonly links = computed(() => {
    const s = this.session;
    const list: { link: string; label: string }[] = [];
    if (s.isStaff()) list.push({ link: '/workflows', label: 'Workflows' });
    if (s.isApprover()) list.push({ link: '/approvals', label: 'Approvals' });
    list.push({ link: '/tasks', label: 'My tasks' }, { link: '/services', label: 'Services' });
    return list;
  });
  protected readonly roles = computed(() => this.session.roles().map((r) => ROLE_LABEL[r] ?? r).join(', '));

  constructor() {
    // Hash navigation doesn't reload the page: close the mobile menu through the runtime's own toggle.
    inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => {
      const b = this.menu().nativeElement;
      if (b.getAttribute('aria-expanded') === 'true') b.click();
    });
  }

  protected signOut() { keycloak.logout({ redirectUri: window.location.origin }); }
}
