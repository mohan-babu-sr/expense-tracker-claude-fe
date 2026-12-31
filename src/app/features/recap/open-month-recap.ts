import { Injector } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { LayoutService } from '../../core/services/layout.service';
import { MonthRecap } from '../../shared/models';
import type { MonthRecapWindow, RecapData } from './month-recap/month-recap';
import { RecapModule } from './recap-module';

/** "See November on Home", or a page to go to. */
export type RecapResult = 'see' | { path: string; query?: Record<string, string> };

/** The month recap (R121 AC11): the whole screen on the phone, one window elsewhere. Imported when it is opened, so Home stays small. */
export function openMonthRecap(injector: Injector, recap: MonthRecap): Observable<RecapResult | undefined> {
  const phone = injector.get(LayoutService).navMode() === 'bar';
  return injector
    .get(MatDialog)
    .open<MonthRecapWindow, RecapData, RecapResult>(RecapModule.entry, {
      data: { recap, phone },
      ariaLabelledBy: 'recap-title',
      autoFocus: 'dialog',
      ...(phone
        ? { width: '100vw', maxWidth: '100vw', height: '100dvh', maxHeight: '100dvh', panelClass: ['full-screen-dialog', 'recap-window'] }
        : { width: '960px', maxWidth: 'calc(100vw - 32px)', panelClass: 'recap-window' }),
    })
    .afterClosed();
}
