import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared-module';
import { ShortcutsDialog } from './shortcuts-dialog/shortcuts-dialog';

/** The window with the laptop's keys (v24.1, R120 AC17): its own file, loaded by LaptopKeys when it is opened. */
@NgModule({ declarations: [ShortcutsDialog], imports: [SharedModule] })
export class ShortcutsModule {
  static readonly entry = ShortcutsDialog;
}
