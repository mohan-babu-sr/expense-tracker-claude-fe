import { DestroyRef, Signal, WritableSignal, inject, signal } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { NotificationService } from '../../../core/services/notification.service';
import { applyServerErrors } from '../../utils/server-errors';

/** Save shows its tick this long before the form closes (design §78.8); nothing for "Reduce motion". */
export const tickTime = (): number => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450);

export interface FormPopup<R> {
  /** Stays true once it is saved, until the form is gone. */
  readonly saving: WritableSignal<boolean>;
  /** Saved: the button is a tick. */
  readonly done: Signal<boolean>;
  close(result?: R): void;
  /** Saved: the tick, then the form closes with the result. */
  finish(result: R): void;
  /** Save was tapped: true when it may be sent. From now on the rows say what is missing. */
  check(form: AbstractControl): boolean;
  /** The words under a field: the server's, else those for the first rule it breaks (`else` = any other). Empty before the first Save. */
  error(control: AbstractControl, words: Record<string, string>): string;
  /** Sends it. The server's field errors go to their rows, anything else is a message. `failed` returning true: nothing more to say. */
  send<T>(request: Observable<T>, form: AbstractControl, saved: (value: T) => void, failed?: (err: HttpErrorResponse) => boolean | void): void;
}

/** For `error` of an amount typed as text or a sum. */
export const AMOUNT_WORDS = { required: 'Enter an amount', min: 'Amount must be greater than 0', sum: 'Finish the sum', else: 'Enter a valid amount' };

/** A form that is a sheet on the phone and a window elsewhere (v24.0, design §78.2). Call it in a field. */
export function formPopup<R>(): FormPopup<R> {
  const dialog = inject<MatDialogRef<unknown, R>>(MatDialogRef, { optional: true });
  const sheet = inject<MatBottomSheetRef<unknown, R>>(MatBottomSheetRef, { optional: true });
  const saving = signal(false);
  const done = signal(false);
  const tried = signal(false);
  const notification = inject(NotificationService);
  let timer: ReturnType<typeof setTimeout> | undefined;
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  const close = (result?: R) => {
    dialog?.close(result);
    sheet?.dismiss(result);
  };
  return {
    saving,
    done,
    close,
    finish: (result) => {
      saving.set(true);
      done.set(true);
      timer = setTimeout(() => close(result), tickTime());
    },
    check: (form) => {
      tried.set(true);
      form.markAllAsTouched();
      return !form.invalid;
    },
    error: (control, words) => {
      const e = control.errors;
      if (!e || !tried()) return '';
      const rule = Object.keys(e)[0];
      return e['server'] ?? words[rule] ?? words['else'] ?? 'Check this';
    },
    send: (request, form, saved, failed) => {
      saving.set(true);
      request.subscribe({
        next: saved,
        error: (err: HttpErrorResponse) => {
          saving.set(false);
          tried.set(true);
          if (failed?.(err)) return;
          if (!applyServerErrors(form, err)) notification.error(errorMessage(err));
        },
      });
    },
  };
}

/** What the opener handed over, from either shape. */
export function popupData<D>(): D {
  return (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA)) as D;
}
