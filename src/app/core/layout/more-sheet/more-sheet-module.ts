import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatBottomSheetModule } from '@angular/material/bottom-sheet';
import { MatIconModule } from '@angular/material/icon';
import { RouterModule } from '@angular/router';
import { AppLogoModule } from '../../../shared/components/app-logo/app-logo-module';
import { installSheetPullDown } from '../../../shared/utils/sheet-pull-down';
import { MoreSheet } from './more-sheet';

/** v16.3: the More sheet on its own (lazy chunk) — the shell's CoreModule never imports it, so does not grow. */
@NgModule({
  declarations: [MoreSheet],
  imports: [CommonModule, RouterModule, MatIconModule, MatBadgeModule, MatBottomSheetModule, AppLogoModule],
})
export class MoreSheetModule {
  constructor() {
    installSheetPullDown();
  }
}
