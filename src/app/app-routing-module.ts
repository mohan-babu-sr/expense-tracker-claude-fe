import { NgModule, inject } from '@angular/core';
import { RouterModule, Routes, provideRouter, withViewTransitions } from '@angular/router';
import { adminGuard, landingGuard, memberGuard, signedInGuard, startPage } from './core/guards/auth.guards';
import { loadHome } from './core/home-code';
import { PageMotion } from './core/services/page-motion.service';

/**
 * Lazy routes (design §5, NFR1): each feature's code is downloaded the first time you open it.
 * `title` sets the browser tab title (Angular's built-in TitleStrategy).
 *
 * v2 (R13, design §8.5): guards are `canMatch`, so a page's code is only downloaded when the person may
 * open it; otherwise the guard redirects to their home (Welcome / pending / admin / dashboard).
 */
const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: startPage },
  {
    path: 'dashboard',
    title: 'Home · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: loadHome, // may already be on its way (R93 AC3)
  },
  {
    path: 'expenses',
    title: 'Expenses · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/expenses/expenses-module').then((m) => m.ExpensesModule),
  },
  {
    path: 'upcoming',
    title: 'Upcoming · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/upcoming/upcoming-module').then((m) => m.UpcomingModule),
  },
  // v26.0 (R122, design §81.6): credit cards.
  {
    path: 'cards',
    title: 'Cards · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/cards/cards-module').then((m) => m.CardsModule),
  },
  {
    path: 'budgets',
    title: 'Budgets · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/budgets/budgets-module').then((m) => m.BudgetsModule),
  },
  {
    path: 'plan',
    title: 'Plan · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/plan/plan-module').then((m) => m.PlanModule),
  },
  {
    path: 'categories',
    title: 'Categories & labels · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/categories/categories-module').then((m) => m.CategoriesModule),
  },
  // v17.9 (R84 AC2–AC5, design §44.4): opened from the bell on every page — not in the menus.
  {
    path: 'notifications',
    title: 'Notifications · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/notifications/notifications-module').then((m) => m.NotificationsModule),
  },
  // v19.6 (R104, design §63.2): opened from Budgets, Plan and Settings › Group — not in the menus.
  {
    path: 'changes',
    title: 'Changes · ExpenseTracker',
    canMatch: [memberGuard],
    loadChildren: () => import('./features/changes/changes-module').then((m) => m.ChangesModule),
  },
  {
    path: 'settings',
    title: 'Settings · ExpenseTracker',
    canMatch: [signedInGuard],
    loadChildren: () => import('./features/settings/settings-module').then((m) => m.SettingsModule),
  },
  {
    path: 'admin',
    title: 'Admin · ExpenseTracker',
    canMatch: [adminGuard],
    loadChildren: () => import('./features/admin/admin-module').then((m) => m.AdminModule),
  },
  // v17.3 (R78 AC1, design §38.2): Terms of use + Privacy policy — open to everyone (no guard), signed in or out,
  // with no navigation around them (`bare`). Own paths, so the chunk loads only when one of them is opened.
  {
    path: 'terms',
    title: 'Terms of use · ExpenseTracker',
    data: { bare: true, full: true, public: true, doc: 'terms' },
    loadChildren: () => import('./features/legal/legal-module').then((m) => m.LegalModule),
  },
  {
    path: 'privacy',
    title: 'Privacy policy · ExpenseTracker',
    data: { bare: true, full: true, public: true, doc: 'privacy' },
    loadChildren: () => import('./features/legal/legal-module').then((m) => m.LegalModule),
  },
  // v17.7 (R82 AC5, design §42.7): Questions and answers — the same reading page and chunk, open signed in or out.
  {
    path: 'questions',
    title: 'Questions and answers · ExpenseTracker',
    data: { bare: true, full: true, public: true, doc: 'questions' },
    loadChildren: () => import('./features/legal/legal-module').then((m) => m.LegalModule),
  },
  // v21.0 (R113, design §72.2): in a browser, before AuthModule's Welcome page. `full`: the whole width.
  {
    path: 'welcome',
    title: 'Welcome · ExpenseTracker',
    data: { bare: true, full: true, quiet: true, public: true },
    canMatch: [landingGuard],
    loadChildren: () => import('./features/landing/landing-module').then((m) => m.LandingModule),
  },
  // Welcome, sign-in, register, admin sign-in, pending (AuthModule decides the paths).
  // Last before '**' so the feature paths above match first. `bare`: no navigation around these pages.
  {
    path: '',
    data: { bare: true, full: true, public: true },
    loadChildren: () => import('./features/auth/auth-module').then((m) => m.AuthModule),
  },
  { path: '**', redirectTo: 'dashboard' },
];

@NgModule({
  imports: [RouterModule],
  // v24.1 (R120 AC14): pages change with the browser's view transitions; an older browser changes them as before.
  providers: [provideRouter(routes, withViewTransitions({ onViewTransitionCreated: (info) => inject(PageMotion).start(info) }))],
  exports: [RouterModule],
})
export class AppRoutingModule {}
