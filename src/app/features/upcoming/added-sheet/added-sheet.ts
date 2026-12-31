import { Component, LOCALE_ID, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormControl } from '@angular/forms';
import { Observable } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { PAYMENT_METHOD_MAP } from '../../../shared/constants';
import { Upcoming } from '../../../shared/models';
import { cardLine, shortDate } from '../../../shared/utils/card-text';
import { daysUntil } from '../../../shared/utils/date.utils';

export type AddedResult = 'undo' | 'change';

/** What an automatic payment did (v26.2, R126 AC6), opened by the phone's message or from the Done list. The page does the rest. */
@Component({
  selector: 'app-added-sheet',
  standalone: false,
  templateUrl: './added-sheet.html',
})
export class AddedSheet {
  protected readonly item = popupData<Upcoming>();
  protected readonly popup = formPopup<AddedResult>();
  private readonly me = inject(AuthService).userMe()?.user.id;
  private readonly datePipe = new DatePipe(inject(LOCALE_ID));

  protected readonly amount = new FormControl(String(this.item.paidAmount ?? this.item.amount));
  protected readonly inRegular = this.item.outcome === 'regular';
  protected readonly when = `Automatic, ${this.datePipe.transform(this.item.doneAt, "d MMM 'at' h:mm a")}`;
  protected readonly payer = this.item.auto && (this.item.auto.userId === this.me ? 'You' : this.item.auto.userName);
  protected readonly paidWith = this.item.auto?.card ? cardLine(this.item.auto.card) : this.item.auto?.method ? PAYMENT_METHOD_MAP[this.item.auto.method].label : '';
  protected readonly next = this.item.nextDue ? shortDate(this.item.nextDue) : '';

  protected readonly canUndo = !!this.item.undoUntil && Date.parse(this.item.undoUntil) > Date.now();
  protected readonly canChange = !!this.item.expenseId;
  /** The end of a day: its last moment is that evening. */
  protected readonly until = !this.canUndo ? '' : daysUntil(this.datePipe.transform(Date.parse(this.item.undoUntil!) - 1000, 'yyyy-MM-dd')!) > 0 ? 'tomorrow night' : 'tonight';

  static open(forms: FormWindow, item: Upcoming): Observable<AddedResult | undefined> {
    return forms.open<AddedSheet, Upcoming, AddedResult>(AddedSheet, { data: item, label: item.title });
  }
}
