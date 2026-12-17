import { ChangeDetectionStrategy, Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Session } from '../core/session';
import { IconComponent } from './icon.component';

/** Search (Ctrl K), notifications and the theme switch. */
@Component({
  standalone: true,
  selector: 'ff-topbar',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'key($event)', '(document:click)': 'outside($event)', '(window:scroll)': 'onScroll()', '[class.scrolled]': 'scrolled()' },
  styles: `
    /* Sticky header: same height as the sidebar's brand row, full width of the content area, hairline underneath. */
    :host { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 10px; height: 72px;
      margin: 0 calc(-1 * var(--gutter)) 28px; padding: 0 var(--gutter);
      background: color-mix(in srgb, var(--panel) 88%, transparent); backdrop-filter: blur(14px) saturate(1.4);
      border-bottom: 1px solid var(--line); transition: box-shadow .3s; }
    :host(.scrolled) { box-shadow: 0 10px 24px -20px rgba(15,18,30,.45); }
    .menu { display: none; }
    @media (max-width: 900px) { .menu { display: grid; } }
    form.search { flex: 1; max-width: 420px; display: flex; align-items: center; gap: 10px; padding: 0 8px 0 16px; border-radius: 99px; border: 1px solid var(--line);
      background: var(--panel); color: var(--dim); box-shadow: var(--shadow-s); transition: border-color .3s, box-shadow .3s; }
    form.search:hover { border-color: var(--line-2); }
    form.search:focus-within { border-color: var(--text); box-shadow: 0 0 0 4px var(--panel-3); }
    form.search input { flex: 1; min-width: 0; border: 0; background: none; outline: none; padding: 10px 0; color: var(--text); }
    form.search input::placeholder { color: var(--dim); }
    kbd { font: 600 11px var(--f-body); padding: 3px 8px; border-radius: 99px; background: var(--panel-2); border: 1px solid var(--line); color: var(--muted); white-space: nowrap; }
    .spacer { flex: 1; }
    .ask { padding: 8px 16px; }
    .ask, .icon-btn, .me { flex: none; }
    form.search { min-width: 0; }
    .bell-wrap { position: relative; }
    .pop { position: absolute; right: 0; top: calc(100% + 10px); width: 300px; padding: 8px; border-radius: 20px; border: 1px solid var(--line); z-index: 40;
      background: var(--panel-solid); box-shadow: var(--shadow-l); animation: ff-pop .35s var(--spring); }
    .pop a { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 14px; text-decoration: none; color: var(--text); transition: background .25s; }
    .pop a:hover { background: var(--panel-2); }
    .pop .ic { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; background: var(--warn-bg); color: var(--warn); flex: none; }
    .pop .ic.v { background: rgba(122,92,255,.12); color: var(--violet-2); }
    .theme { overflow: hidden; }
    .theme ff-icon { position: absolute; transition: transform .6s var(--spring), opacity .35s; }
    .theme .sun { opacity: 0; transform: rotate(90deg) scale(.4); }
    :host-context(html[data-theme=dark]) .theme .sun { opacity: 1; transform: none; }
    :host-context(html[data-theme=dark]) .theme .moon { opacity: 0; transform: rotate(-90deg) scale(.4); }
    .theme:hover .moon { transform: rotate(-20deg); }
    .me { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; font: 600 13px var(--f-display); color: #fff; flex: none;
      background: linear-gradient(150deg, #ffb36b, #ff7fb5 50%, #8b6cff); box-shadow: 0 0 0 3px var(--panel), 0 6px 16px -8px rgba(15,18,30,.5); }
    @media (max-width: 640px) { :host { gap: 8px; } .ask span, kbd, .me { display: none; } .ask { padding: 0; width: 40px; height: 40px; } }
  `,
  template: `
    <button type="button" class="icon-btn menu" aria-label="Open menu" (click)="menu.emit()"><ff-icon name="menu" /></button>
    <form class="search" role="search" (submit)="search($event)">
      <ff-icon name="search" [size]="16" />
      <input #q type="search" aria-label="Search workflows" placeholder="Search workflows, tasks…" />
      <kbd>Ctrl K</kbd>
    </form>
    <span class="spacer"></span>
    @if (session.isOwner()) {
      <a routerLink="/new" class="btn btn-ai ask" aria-label="Ask Forge AI to draft a workflow"><ff-icon name="sparkle" [size]="16" /><span>Ask Forge AI</span></a>
    }
    <div class="bell-wrap">
      <button type="button" class="icon-btn" [attr.aria-expanded]="open()" aria-haspopup="true"
        [attr.aria-label]="'Notifications, ' + total() + ' waiting'" (click)="open.set(!open())">
        <ff-icon name="bell" [size]="18" />@if (total()) { <span class="dot"></span> }
      </button>
      @if (open()) {
        <div class="pop" role="menu">
          <a routerLink="/tasks" role="menuitem" (click)="open.set(false)">
            <span class="ic"><ff-icon name="tasks" /></span>
            <span><b>{{ session.taskCount() }} task{{ session.taskCount() === 1 ? '' : 's' }}</b><br /><span class="small muted">waiting in your inbox</span></span>
          </a>
          @if (session.isApprover()) {
            <a routerLink="/approvals" role="menuitem" (click)="open.set(false)">
              <span class="ic v"><ff-icon name="approve" /></span>
              <span><b>{{ session.approvalCount() }} approval{{ session.approvalCount() === 1 ? '' : 's' }}</b><br /><span class="small muted">sent to you for a decision</span></span>
            </a>
          }
        </div>
      }
    </div>
    <button type="button" class="icon-btn theme" [attr.aria-label]="session.dark() ? 'Switch to light theme' : 'Switch to dark theme'"
      (click)="toggle($event)">
      <ff-icon class="sun" name="sun" [size]="18" /><ff-icon class="moon" name="moon" [size]="17" />
    </button>
    @if (session.me()) { <span class="me" [title]="session.displayName()" aria-hidden="true">{{ session.initials() }}</span> }
  `,
})
export class TopbarComponent {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly menu = output<void>();
  protected readonly open = signal(false);
  /** Shows a hairline under the header once the page scrolls. */
  protected readonly scrolled = signal(false);
  protected readonly total = () => this.session.taskCount() + (this.session.isApprover() ? this.session.approvalCount() : 0);
  private readonly q = viewChild.required<ElementRef<HTMLInputElement>>('q');

  protected onScroll() { this.scrolled.set(window.scrollY > 4); }

  protected key(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.q().nativeElement.focus(); }
    if (e.key === 'Escape') this.open.set(false);
  }

  protected outside(e: MouseEvent) {
    if (this.open() && !this.host.querySelector('.bell-wrap')?.contains(e.target as Node)) this.open.set(false);
  }

  protected search(e: Event) {
    e.preventDefault();
    const q = this.q().nativeElement.value.trim();
    this.router.navigate(['/workflows'], { queryParams: q ? { q } : {} });
  }

  protected toggle(e: MouseEvent) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.session.toggleTheme(e.clientX || b.left + b.width / 2, e.clientY || b.top + b.height / 2);
  }
}
