import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';

/** A page that may hold work the user hasn't saved. */
export interface LeaveCheck {
  canLeave(): boolean | Observable<boolean>;
}

/** R55 AC8: leaving Add several with unsaved rows asks "Discard 5 rows?" first. */
export const unsavedRowsGuard: CanDeactivateFn<LeaveCheck> = (page) => page.canLeave();
