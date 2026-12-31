import { Component, booleanAttribute, computed, inject, input, output } from '@angular/core';
import { CardService } from '../../../core/services/card.service';
import { PAYMENT_METHODS } from '../../constants';
import { CardOnExpense, PaymentMethod } from '../../models';
import { cardLine } from '../../utils/card-text';
import { Paid, billOf, withOwn } from '../../utils/payment-key';
import { ChoiceTile } from '../choice-tiles/choice-tiles';

/**
 * Payment with "Which card?" under it (v26.0, R122 AC4, AC5): one for Add, Edit and Add several. Without any card it is the tiles alone.
 * `done` in the answer: chosen, the row may close; Card itself stays open to choose which one.
 */
@Component({
  selector: 'app-payment-choices',
  standalone: false,
  templateUrl: './payment-choices.html',
  styleUrl: './payment-choices.scss',
})
export class PaymentChoices {
  readonly method = input.required<PaymentMethod | null>();
  readonly cardId = input.required<string | null>();
  readonly columns = input(3);
  /** The expense's day: which bill it goes to. */
  readonly date = input.required<string>();
  /** My own spending ("still your expense"). */
  readonly mine = input(true);
  /** Add several: payment is optional there. */
  readonly optional = input(false, { transform: booleanAttribute });
  /** The card it was paid with, which may not be in the list any more. */
  readonly own = input<CardOnExpense | null | undefined>(null);
  /** Chosen when Card is tapped: the one used last. */
  readonly last = input<string | null>(null);
  readonly picked = output<Paid & { done: boolean }>();

  private readonly cards = inject(CardService).choices;

  protected readonly tiles = computed<ChoiceTile[]>(() => [
    ...PAYMENT_METHODS.map((p) => ({ id: p.value, label: p.label, icon: p.icon })),
    ...(this.optional() ? [{ id: '', label: 'Not given', icon: 'money_off' }] : []),
  ]);
  protected readonly choices = computed(() => {
    const list = withOwn(this.cards(), this.own());
    return !list.length || this.method() !== 'Card'
      ? []
      : list.map((c) => ({ id: c.id, colour: c.shade ?? c.colour, title: cardLine(c), line: c.closesOn || c.owner ? billOf(c, this.date(), this.mine()) : 'Can’t be chosen any more' }));
  });

  protected choose(id: string): void {
    const method = (id || null) as PaymentMethod | null;
    if (method !== 'Card' || !withOwn(this.cards(), this.own()).length) return this.picked.emit({ paymentMethod: method, cardId: null, done: true });
    if (this.method() === 'Card') return; // the cards are open already
    const last = this.cards().some((c) => c.id === this.last()) ? this.last() : null;
    this.picked.emit({ paymentMethod: 'Card', cardId: last, done: false });
  }

  protected chooseCard(cardId: string | null): void {
    this.picked.emit({ paymentMethod: 'Card', cardId, done: true });
  }
}
