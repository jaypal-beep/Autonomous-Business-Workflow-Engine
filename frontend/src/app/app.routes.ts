import { Routes } from '@angular/router';

// Pages load on first visit, so each screen's code stays out of the first download.
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./pages/home.component').then((m) => m.HomeComponent) },
  { path: 'workflows', loadComponent: () => import('./pages/workflows.component').then((m) => m.WorkflowsComponent) },
  { path: 'new', loadComponent: () => import('./pages/new-workflow.component').then((m) => m.NewWorkflowComponent) },
  { path: 'w/:key', loadComponent: () => import('./pages/studio/studio.component').then((m) => m.StudioComponent) },
  { path: 'approvals', loadComponent: () => import('./pages/approvals.component').then((m) => m.ApprovalsComponent) },
  { path: 'tasks', loadComponent: () => import('./pages/tasks.component').then((m) => m.TasksComponent) },
  { path: 'tasks/:id', loadComponent: () => import('./pages/task.component').then((m) => m.TaskComponent) },
  { path: 'services', loadComponent: () => import('./pages/services.component').then((m) => m.ServicesComponent) },
  { path: 'admin', pathMatch: 'full', redirectTo: 'admin/users' },
  { path: 'admin/:section', loadComponent: () => import('./pages/admin/admin.component').then((m) => m.AdminComponent) },
  { path: '**', loadComponent: () => import('./pages/not-found.component').then((m) => m.NotFoundComponent) },
];
