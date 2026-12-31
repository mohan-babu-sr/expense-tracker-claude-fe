import { NgModule } from '@angular/core';
import { PublicModule } from '../../shared/public/public-module';
import { SharedModule } from '../../shared/shared-module';

import { LegalPage } from './legal-page/legal-page';
import { LegalRoutingModule } from './legal-routing-module';

/** v17.3 (R78 AC1, design §38.2): Terms of use + Privacy policy. Lazy; imports ONLY SharedModule (and its PublicModule) for UI (CLAUDE.md). */
@NgModule({
  declarations: [LegalPage],
  imports: [SharedModule, PublicModule, LegalRoutingModule],
})
export class LegalModule {}
