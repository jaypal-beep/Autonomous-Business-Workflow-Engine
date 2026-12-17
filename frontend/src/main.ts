import 'zone.js';
// UX4G documented runtime (dropdowns, counters), then the app. Styles are listed in angular.json.
import 'ux4g-web-components/design-system';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { initAuth } from './app/core/auth';
import { restoreMode } from './app/core/theme-mode';
import { installStub } from './dev-stub';

restoreMode();

async function start() {
  // installStub() is an empty function in every build except the dev-only "preview" configuration.
  const stubbed = await installStub();
  if (!stubbed) await initAuth();
  await bootstrapApplication(AppComponent, appConfig);
}

start().catch(() => {
  const boot = document.getElementById('ff-boot');
  if (boot) boot.textContent = 'Sign-in service is not reachable. Try again in a minute.';
});
