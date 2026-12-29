import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, catchError, concat, defer, ignoreElements, map, of, switchMap, tap } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LabelService } from '../../../core/services/label.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ExpenseLabelsInput } from '../../models';

/** Stores labels on expenses at once, with "Undo" in the message (v22.0, R114 AC7, AC16). Works on everybody's expenses. */
@Injectable({ providedIn: 'root' })
export class LabelSaver {
  private readonly labels = inject(LabelService);
  private readonly notification = inject(NotificationService);
  private readonly events = inject(ExpenseEventsService);

  /** Emits 'saved', later 'undone' if Undo was tapped; completes without anything when it failed (the message is shown here). */
  save(input: ExpenseLabelsInput, message: (count: number) => string): Observable<'saved' | 'undone'> {
    return this.send(input).pipe(
      switchMap(({ count, undo }) => {
        const text = message(count);
        if (!undo.length) return of('saved' as const).pipe(tap(() => this.notification.success(text))); // somebody was faster
        return concat(
          of('saved' as const),
          defer(() => this.notification.undo(text)).pipe(
            switchMap(() => this.send({ items: undo })),
            tap(() => this.notification.success('Labels are back as before')),
            map(() => 'undone' as const),
          ),
        );
      }),
    );
  }

  private send(input: ExpenseLabelsInput) {
    return this.labels.onExpenses(input, skipErrorSnackbar()).pipe(
      tap(() => this.events.notifyChanged()),
      catchError((err: HttpErrorResponse) => {
        this.notification.error(errorMessage(err));
        return concat(this.labels.refresh().pipe(ignoreElements(), catchError(() => EMPTY)), EMPTY); // perhaps a label was deleted
      }),
    );
  }
}
