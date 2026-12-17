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
  host: { '(document:keydown)': 'key($event)', '(document:click)': 'outside($event)' },
  styles: `
    :host { display: flex; align-items: center; gap: 12px; margin-bottom: 26px; }
    .menu { display: none; }
    @media (max-width: 900px) { .menu { display: grid; } }
    form.search { flex: 1; max-width: 460px; display: flex; align-items: center; gap: 10px; padding: 0 12px 0 14px; border-radius: 12px; border: 1px solid var(--line);
      background: var(--panel-2); color: var(--dim); transition: border-color .3s, box-shadow .3s; }
    form.search:hover, form.search:focus-within { border-color: var(--line-2); box-shadow: 0 0 0 4px rgba(139,108,255,.1); }
    form.search input { flex: 1; min-width: 0; border: 0; background: none; outline: none; padding: 11px 0; color: var(--text); }
    form.search input::placeholder { color: var(--dim); }
    kbd { font: 600 11px var(--f-body); padding: 2px 7px; border-radius: 6px; border: 1px solid var(--line-2); color: var(--muted); white-space: nowrap; }
    .spacer { flex: 1; }
    .bell-wrap { position: relative; }
    .pop { position: absolute; right: 0; top: calc(100% + 10px); width: 300px; padding: 8px; border-radius: 18px; border: 1px solid var(--line-2); z-index: 40;
      background: var(--panel-solid); box-shadow: 0 24px 60px -20px rgba(0,0,0,.6); animation: ff-pop .35s var(--spring); }
    .pop a { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 12px; text-decoration: none; color: var(--text); transition: background .25s; }
    .pop a:hover { background: var(--panel-3); }
    .pop .ic { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; background: rgba(255,154,60,.14); color: var(--saffron-2); flex: none; }
    .pop .ic.v { background: rgba(139,108,255,.14); color: var(--violet-2); }
    .theme { overflow: hidden; }
    .theme ff-icon { position: absolute; transition: transform .6s var(--spring), opacity .35s; }
    .theme .moon { opacity: 0; transform: rotate(-90deg) scale(.4); }
    :host-context(html[data-theme=light]) .theme .sun { opacity: 0; transform: rotate(90deg) scale(.4); }
    :host-context(html[data-theme=light]) .theme .moon { opacity: 1; transform: none; }
    .theme:hover .sun { transform: rotate(45deg); }
  `,
  template: `
    <button type="button" class="icon-btn menu" aria-label="Open menu" (click)="menu.emit()"><ff-icon name="menu" /></button>
    <form class="search" role="search" (submit)="search($event)">
      <ff-icon name="search" [size]="16" />
      <input #q type="search" aria-label="Search workflows" placeholder="Search workflows…" />
      <kbd>Ctrl K</kbd>
    </form>
    <span class="spacer"></span>
    <div class="bell-wrap">
      <button type="button" class="icon-btn" [attr.aria-expanded]="open()" aria-haspopup="true"
        [attr.aria-label]="'Notifications, ' + total() + ' waiting'" (click)="open.set(!open())">
        <ff-icon name="bell" />@if (total()) { <span class="dot"></span> }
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
    <button #theme type="button" class="icon-btn theme" [attr.aria-label]="session.dark() ? 'Switch to light theme' : 'Switch to dark theme'"
      (click)="toggle($event)">
      <ff-icon class="sun" name="sun" [size]="19" /><ff-icon class="moon" name="moon" />
    </button>
  `,
})
export class TopbarComponent {
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly menu = output<void>();
  protected readonly open = signal(false);
  protected readonly total = () => this.session.taskCount() + (this.session.isApprover() ? this.session.approvalCount() : 0);
  private readonly q = viewChild.required<ElementRef<HTMLInputElement>>('q');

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
