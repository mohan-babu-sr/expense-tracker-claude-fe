import { CommonModule } from '@angular/common';
import { NgModule, inject } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSidenavModule } from '@angular/material/sidenav';
import { RouterModule } from '@angular/router';

import { ConnectionBar } from './layout/connection-bar/connection-bar';
import { BottomNav } from './layout/bottom-nav/bottom-nav';
import { NavRail } from './layout/nav-rail/nav-rail';
import { PrivacyToggleModule } from './layout/privacy-toggle/privacy-toggle-module';
import { Shell } from './layout/shell/shell';
import { SlimBar } from './layout/slim-bar/slim-bar';
import { SideNav } from './layout/side-nav/side-nav';
import { AppLogoModule } from '../shared/components/app-logo/app-logo-module';

/**
 * CoreModule — app-wide singletons + the app shell (CLAUDE.md, design §4).
 * Services use `providedIn: 'root'`; interceptors are registered in AppModule.
 *
 * Imports only the Material modules the shell uses — NOT SharedModule. Importing SharedModule
 * here would put all 25 Material modules in the main bundle (measured 409 kB → 797 kB);
 * feature pages get them lazily through SharedModule instead. MatList is avoided too: it pulls
 * in @angular/forms (~65 kB), so the nav links are plain styled <a> elements.
 *
 * Import ONLY in AppModule; the constructor throws if it is imported a second time.
 */
@NgModule({
  // v16.7 (R72 AC5): no phone toolbar any more — the page header carries the eye (PrivacyToggleModule, shared).
  declarations: [Shell, SideNav, NavRail, BottomNav, ConnectionBar, SlimBar],
  imports: [
    CommonModule,
    RouterModule,
    MatSidenavModule,
    MatIconModule,
    MatProgressBarModule,
    MatBadgeModule, // pending join requests on Settings (R13 AC7) — a few kB
    AppLogoModule, // v16.0 (R65 AC4): the Slice logo in the side nav and rail — no SharedModule
    PrivacyToggleModule, // v16.7: the eye — also used by the phone's page header (SharedModule)
  ],
  exports: [Shell],
})
export class CoreModule {
  constructor() {
    const parent = inject(CoreModule, { optional: true, skipSelf: true });
    if (parent) {
      throw new Error('CoreModule is already loaded. Import it in AppModule only.');
    }
    // v5 (R21, design §13.2): every <mat-icon>name</mat-icon> uses Material Symbols Rounded instead of the old
    // Material Icons font. 'mat-ligature-font' keeps [fontIcon] working (the name is drawn via ::before).
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-rounded', 'mat-ligature-font');
  }
}
