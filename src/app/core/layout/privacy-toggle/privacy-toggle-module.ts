import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PrivacyToggle } from './privacy-toggle';

/**
 * v16.7 (R72 AC5, design §32): the eye on its own module, like AppLogoModule — the shell (CoreModule: side nav, rail)
 * and the pages (SharedModule: the phone's page header) both use it, and CoreModule still never imports SharedModule.
 */
@NgModule({
  declarations: [PrivacyToggle],
  imports: [CommonModule, MatIconModule],
  exports: [PrivacyToggle],
})
export class PrivacyToggleModule {}
