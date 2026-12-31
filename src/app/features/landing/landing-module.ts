import { NgModule } from '@angular/core';
import { PublicModule } from '../../shared/public/public-module';
import { SharedModule } from '../../shared/shared-module';

import { LandingFeatures } from './landing-features/landing-features';
import { LandingHero } from './landing-hero/landing-hero';
import { LandingMonth } from './landing-month/landing-month';
import { LandingPage } from './landing-page/landing-page';
import { LandingPrivacy } from './landing-privacy/landing-privacy';
import { LandingRoutingModule } from './landing-routing-module';
import { LandingStory } from './landing-story/landing-story';

/** v21.0 (R113, design §72): the public landing page. Lazy; imports ONLY SharedModule (and its PublicModule) for UI (CLAUDE.md). */
@NgModule({
  declarations: [LandingPage, LandingHero, LandingStory, LandingMonth, LandingFeatures, LandingPrivacy],
  imports: [SharedModule, PublicModule, LandingRoutingModule],
})
export class LandingModule {}
