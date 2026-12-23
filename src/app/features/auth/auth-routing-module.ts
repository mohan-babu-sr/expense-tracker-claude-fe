import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { agreeGuard, guestGuard, noGroupGuard, pendingGuard } from '../../core/guards/auth.guards';
import { AdminSignInPage } from './admin-sign-in-page/admin-sign-in-page';
import { AgreePage } from './agree-page/agree-page';
import { ForgotPinPage } from './forgot-pin-page/forgot-pin-page';
import { NoGroupPage } from './no-group-page/no-group-page';
import { PendingPage } from './pending-page/pending-page';
import { RegisterPage } from './register-page/register-page';
import { SignInPage } from './sign-in-page/sign-in-page';
import { WelcomePage } from './welcome-page/welcome-page';

/** R13 AC1–AC5, design §8.5. Signed-in people are sent to their home by guestGuard. */
const routes: Routes = [
  { path: 'welcome', title: 'Welcome · ExpenseTracker', component: WelcomePage, canActivate: [guestGuard] },
  { path: 'sign-in', title: 'Sign in · ExpenseTracker', component: SignInPage, canActivate: [guestGuard] },
  { path: 'register', title: 'Create account · ExpenseTracker', component: RegisterPage, canActivate: [guestGuard] },
  { path: 'forgot-pin', title: 'Forgot PIN · ExpenseTracker', component: ForgotPinPage, canActivate: [guestGuard] }, // R61 AC5
  {
    path: 'admin-sign-in',
    title: 'Admin sign in · ExpenseTracker',
    component: AdminSignInPage,
    canActivate: [guestGuard],
  },
  { path: 'pending', title: 'Waiting for approval · ExpenseTracker', component: PendingPage, canActivate: [pendingGuard] },
  // v17.6 (R81 AC7): left or removed — join or create a group
  { path: 'no-group', title: 'No group · ExpenseTracker', component: NoGroupPage, canActivate: [noGroupGuard] },
  // v18.4 (R91 AC5–AC6): first sign-in of an account the admin made, or changed texts
  { path: 'agree', title: 'Terms and privacy · ExpenseTracker', component: AgreePage, canActivate: [agreeGuard] },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AuthRoutingModule {}
