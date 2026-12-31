import { NgModule } from '@angular/core';
import { SharedModule } from '../shared-module';
import { RevealDirective } from './reveal.directive';
import { Ring } from './ring/ring';

/**
 * v26.1 (R125, design §82.1): the ring and the movement of the pages before signing in. Kept OUT of SharedModule on purpose (like RichTextModule):
 * nobody who is signed in downloads it. Imported by LandingModule, AuthModule and LegalModule.
 */
@NgModule({
  declarations: [Ring, RevealDirective],
  imports: [SharedModule],
  exports: [Ring, RevealDirective],
})
export class PublicModule {}
