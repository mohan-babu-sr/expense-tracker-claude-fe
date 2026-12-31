import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { NotificationService } from '../../core/services/notification.service';
import { RefreshService } from '../../core/services/refresh.service';

/** Somebody changed the goals in the meantime: the form is out of date, so it closes and the page loads again. True = said. */
export function goalsChanged(): (err: HttpErrorResponse, popup: { close(): void }) => boolean {
  const refresher = inject(RefreshService);
  const notification = inject(NotificationService);
  return (err, popup) => {
    if (err.error?.code !== 'GOALS_CHANGED') return false;
    popup.close();
    refresher.refresh();
    notification.error(err.error.message);
    return true;
  };
}
