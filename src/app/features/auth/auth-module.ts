import { NgModule } from '@angular/core';
import { PublicModule } from '../../shared/public/public-module';
import { SharedModule } from '../../shared/shared-module';

import { AdminSignInPage } from './admin-sign-in-page/admin-sign-in-page';
import { AgreePage } from './agree-page/agree-page';
import { AuthCard } from './auth-card/auth-card';
import { AuthRoutingModule } from './auth-routing-module';
import { ChangeCodeSheet } from './change-code-sheet/change-code-sheet';
import { ForgotPinPage } from './forgot-pin-page/forgot-pin-page';
import { GroupChoice } from './group-choice/group-choice';
import { MemberCard } from './member-card/member-card';
import { NoGroupPage } from './no-group-page/no-group-page';
import { PendingPage } from './pending-page/pending-page';
import { RegisterPage } from './register-page/register-page';
import { SignInPage } from './sign-in-page/sign-in-page';
import { WelcomePage } from './welcome-page/welcome-page';

/** Lazy-loaded (R13, design §8.5): Welcome, sign in, create account, forgot PIN, admin sign in, pending. Imports ONLY SharedModule (and its PublicModule) for UI. */
@NgModule({
  declarations: [
    AuthCard,
    MemberCard,
    WelcomePage,
    SignInPage,
    RegisterPage,
    ForgotPinPage,
    AdminSignInPage,
    PendingPage,
    ChangeCodeSheet,
    GroupChoice,
    NoGroupPage,
    AgreePage,
  ],
  imports: [SharedModule, PublicModule, AuthRoutingModule],
})
export class AuthModule {}
