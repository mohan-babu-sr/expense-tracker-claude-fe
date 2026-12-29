import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';

import { LandingFeatures } from './landing-features/landing-features';
import { LandingMonth } from './landing-month/landing-month';
import { LandingPage } from './landing-page/landing-page';
import { LandingPrivacy } from './landing-privacy/landing-privacy';
import { LandingRoutingModule } from './landing-routing-module';

/** v21.0 (R113, design §72): the public landing page. Lazy; imports ONLY SharedModule for UI (CLAUDE.md). */
@NgModule({
  declarations: [LandingPage, LandingMonth, LandingFeatures, LandingPrivacy],
  imports: [SharedModule, LandingRoutingModule],
})
export class LandingModule {}
