import { Injector } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { NotificationsPanel } from './notifications-panel/notifications-panel';
// The module is imported for its side effect: it puts the panel's template scope into this lazy chunk.
import './notifications-module';

/** v18.9 (R97, design §56): the bell loads THIS file with import() on the first click, so nothing is added to the first page load. */
export function openNotificationsPanel(injector: Injector): MatDialogRef<NotificationsPanel> {
  return injector.get(MatDialog).open(NotificationsPanel, {
    panelClass: 'notifications-panel',
    ariaLabelledBy: 'notifications-panel-title',
    position: { top: '12px', right: '12px' },
    width: '420px',
    maxWidth: 'calc(100vw - 24px)',
    height: 'calc(100dvh - 24px)',
    enterAnimationDuration: 0, // it slides in instead (styles.scss)
    exitAnimationDuration: 180,
  });
}
