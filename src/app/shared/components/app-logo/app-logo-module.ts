import { NgModule } from '@angular/core';
import { AppLogo } from './app-logo';

/**
 * v16.0 (design §31.4): the logo on its own, so the app shell (CoreModule — no SharedModule, see core-module.ts) and
 * the feature pages (through SharedModule's exports) both draw the same one.
 */
@NgModule({
  declarations: [AppLogo],
  exports: [AppLogo],
})
export class AppLogoModule {}
