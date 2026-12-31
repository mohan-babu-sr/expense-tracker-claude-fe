import { Component, computed, input, output } from '@angular/core';
import { CardDue } from '../../../shared/models';
import { dueLevel } from '../../../shared/pipes/days-left.pipe';
import { shortDate } from '../../../shared/utils/card-text';
import { inrExact } from '../../../shared/utils/money';

/** A card's bill in Upcoming (v26.0, R122 AC21): the row opens the card, the tick opens Record payment. Only the card's owner has it. */
@Component({
  selector: 'app-card-due-item',
  standalone: false,
  templateUrl: './card-due-item.html',
  styleUrl: '../../../shared/components/upcoming-item/upcoming-item.scss',
})
export class CardDueItem {
  readonly item = input.required<CardDue>();
  readonly pay = output<CardDue>();
  protected readonly level = computed(() => dueLevel(this.item().dueOn));
  protected readonly due = computed(() => shortDate(this.item().dueOn));
  protected readonly more = computed(() => (this.item().paid > 0 ? `${inrExact(this.item().paid)} paid` : 'only I see it'));
}
