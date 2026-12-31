import { Component, inject } from '@angular/core';
import { Observable, switchMap } from 'rxjs';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { CardService } from '../../../core/services/card.service';
import { NotificationService } from '../../../core/services/notification.service';
import { formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { CardDetails } from '../../../shared/models';
import { billName } from '../../../shared/utils/card-text';
import { FormGroup } from '@angular/forms';

export type RemoveCardResult = 'pay' | 'removed';

/** Remove a card (v26.0, R122 AC16, AC17): only when everything is paid; else what is open, and the way to pay it. */
@Component({
  selector: 'app-remove-card-sheet',
  standalone: false,
  templateUrl: './remove-card-sheet.html',
  styleUrl: './remove-card-sheet.scss',
})
export class RemoveCardSheet {
  private readonly cards = inject(CardService);
  private readonly notification = inject(NotificationService);
  protected readonly popup = formPopup<RemoveCardResult>();
  protected readonly card = popupData<CardDetails>();
  protected readonly bill = this.card.bill ? billName(this.card.bill.closesOn) : '';
  /** The parts add up to what is owed also when the last bill was paid too much. */
  protected readonly since = Math.round((this.card.owed - this.card.left) * 100) / 100;

  static open(forms: FormWindow, card: CardDetails): Observable<RemoveCardResult | undefined> {
    return forms.open<RemoveCardSheet, CardDetails, RemoveCardResult>(RemoveCardSheet, {
      data: card,
      label: card.owed > 0 ? 'Pay first, then remove' : `Remove ${card.name}?`,
    });
  }

  protected remove(): void {
    this.popup.send(this.cards.remove(this.card.id, skipErrorSnackbar()), new FormGroup({}), () => {
      this.popup.close('removed');
      this.notification
        .undo(`${this.card.name} removed`, 'Undo', 8000)
        .pipe(switchMap(() => this.cards.restore(this.card.id)))
        .subscribe(() => this.notification.success('Card restored'));
    });
  }
}
