import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { fmtDate, listServices, myApplications, startService, type ApplicationItem, type LiveService } from '../core/api';
import { AlertComponent } from '../shared/alert.component';
import { BusyComponent, LoadingComponent, errorText } from '../shared/loading.component';
import { TagComponent } from '../shared/tags.component';

/** Live services anyone signed in can apply for (FR-009), and where each of the user's applications is now. */
@Component({
  standalone: true,
  selector: 'ff-services',
  imports: [RouterLink, AlertComponent, BusyComponent, LoadingComponent, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-l">
      <div>
        <h1 class="ux4g-heading-l-strong">Services</h1>
        <p class="ux4g-body-m-default ux4g-text-neutral-secondary">Apply for a live service, then follow your application here.</p>
      </div>
      @if (started(); as s) {
        <ff-alert kind="success" title="Application {{ s }} started">
          Your first step is waiting in <a routerLink="/tasks" class="ux4g-text-link-m">My tasks</a>.
        </ff-alert>
      }
      @if (error()) { <ff-alert kind="error" title="That didn't work">{{ error() }}</ff-alert> }

      @if (services(); as list) {
        @if (list.length === 0) {
          <ff-alert kind="info" title="No live services yet">A workflow appears here once it is approved and made live.</ff-alert>
        } @else {
          <ul class="ux4g-grid ux4g-grid-cols-12 ux4g-gap-xs">
            @for (s of list; track s.key) {
              <li class="ux4g-cols-span-12 ux4g-lg-cols-span-4 ux4g-card ux4g-card-outline">
                <div class="ux4g-card-body ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
                  <h2 class="ux4g-heading-s-strong">{{ s.name }}</h2>
                  @if (s.nameGu) { <p class="ux4g-body-s-default ux4g-text-neutral-secondary" lang="gu">{{ s.nameGu }}</p> }
                  <div class="ux4g-d-flex ux4g-ai-center ux4g-gap-x-s ux4g-flex-wrap">
                    <button type="button" class="ux4g-btn ux4g-btn-primary ux4g-btn-m" [disabled]="busy() !== null" (click)="start(s)">
                      <span class="ux4g-icon-outlined" aria-hidden="true">edit_document</span>Apply
                    </button>
                    @if (busy() === s.key) { <ff-busy text="Starting…" /> }
                  </div>
                </div>
              </li>
            }
          </ul>
        }
      } @else {
        <ff-loading label="Loading services" />
      }

      <section aria-labelledby="mine" class="ux4g-d-flex ux4g-flex-column ux4g-gap-y-s">
        <h2 id="mine" class="ux4g-heading-s-strong">My applications</h2>
        @if (apps(); as apps) {
          @if (apps.length === 0) {
            <p class="ux4g-body-m-default ux4g-text-neutral-secondary">You haven't applied for anything yet.</p>
          } @else {
            <div class="ux4g-table-responsive ux4g-table-rounded">
              <table class="ux4g-table ux4g-table-m">
                <thead><tr><th>Application</th><th>Service</th><th>Started</th><th>Where it is now</th></tr></thead>
                <tbody>
                  @for (a of apps; track a.id) {
                    <tr>
                      <td>{{ a.reference }}</td>
                      <td>{{ a.processName }}</td>
                      <td>{{ date(a.startedAt) }}</td>
                      <td>
                        @if (a.finished) {
                          <ff-tag look="ux4g-tag-filled-success" icon="check_circle">{{ a.where }}</ff-tag>
                        } @else {
                          {{ a.where }}
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        } @else {
          <ff-loading label="Loading your applications" />
        }
      </section>
    </div>
  `,
})
export class ServicesComponent {
  protected readonly services = signal<LiveService[] | null>(null);
  protected readonly apps = signal<ApplicationItem[] | null>(null);
  protected readonly busy = signal<string | null>(null);
  protected readonly started = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly date = fmtDate;

  constructor() {
    listServices().then((s) => this.services.set(s)).catch((e) => { this.services.set([]); this.error.set(errorText(e)); });
    this.loadApps();
  }

  private loadApps() { myApplications().then((a) => this.apps.set(a)).catch(() => this.apps.set([])); }

  protected async start(s: LiveService) {
    this.busy.set(s.key);
    this.error.set(null);
    try {
      const r = await startService(s.key);
      this.started.set(r.reference);
      this.loadApps();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.busy.set(null);
    }
  }
}
