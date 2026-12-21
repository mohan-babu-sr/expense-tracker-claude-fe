import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { adminPasswordChangedGuard } from '../../core/guards/auth.guards';
import { AdminActivityPage } from './admin-activity-page/admin-activity-page';
import { AdminFeedbackPage } from './admin-feedback-page/admin-feedback-page';
import { AdminGroupsPage } from './admin-groups-page/admin-groups-page';
import { AdminUsersPage } from './admin-users-page/admin-users-page';
import { ChangePasswordPage } from './change-password-page/change-password-page';

/** The parent route (app-routing) already requires the admin; here: password first (R13 AC5). */
const routes: Routes = [
  { path: 'password', component: ChangePasswordPage },
  {
    path: '',
    canActivateChild: [adminPasswordChangedGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'users' },
      { path: 'users', component: AdminUsersPage },
      { path: 'groups', component: AdminGroupsPage },
      { path: 'feedback', component: AdminFeedbackPage }, // v17.7 (R82 AC8)
      { path: 'activity', component: AdminActivityPage }, // v17.8 (R83 AC7)
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AdminRoutingModule {}
