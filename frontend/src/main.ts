import 'zone.js';
import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { StartError, authMode, initAuth } from './app/core/auth';
import { restoreMode } from './app/core/theme-mode';

restoreMode();

async function start() {
  // Every screen loads its data from the API (/api, proxied to the .NET service on 8081 by proxy.conf.json).
  const signedIn = await initAuth();
  if (!signedIn && authMode() === 'local') {
    // Local sign-in (API in Development with AUTH_MODE=Local): pick a person first; signing in reloads the page.
    const { SignInComponent } = await import('./app/pages/sign-in.component');
    await bootstrapApplication(SignInComponent);
    return;
  }
  await bootstrapApplication(AppComponent, appConfig);
}

start().catch((e: unknown) => {
  const boot = document.getElementById('ff-boot');
  if (boot) boot.textContent = e instanceof StartError ? e.message : 'The sign-in service is not reachable. Try again in a minute.';
});
