import { Injector } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ShortcutsModule } from './shortcuts-module';

export function openShortcuts(injector: Injector): void {
  injector.get(MatDialog).open(ShortcutsModule.entry, { width: '400px', maxWidth: 'calc(100vw - 32px)', autoFocus: 'dialog', ariaLabelledBy: 'shortcuts-title' });
}
