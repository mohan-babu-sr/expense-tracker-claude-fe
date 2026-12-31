import { Component, booleanAttribute, computed, input } from '@angular/core';
import { CardColour } from '../../models';

/**
 * A card as a picture (v26.0, design §81.6). Small: in a row, only its colour. `large`: with name, last 4 digits and a line below.
 * Somebody else's card (`null`) is grey, whatever colour they gave it; "another" is the card that isn't saved here.
 */
@Component({
  selector: 'app-card-picture',
  standalone: false,
  template: `<span class="card" [class]="'card card--' + (colour() ?? 'shared')" [class.card--large]="large()">
    <span class="card__chip"></span>
    @if (large()) {
      <span class="card__name">{{ name() || 'New card' }}</span>
      <span class="card__digits">•••• {{ digits() }}</span>
      <span class="card__line">{{ line() }}</span>
    } @else {
      <span class="card__stripe"></span>
    }
  </span>`,
  styleUrl: './card-picture.scss',
  host: { 'aria-hidden': 'true' },
})
export class CardPicture {
  readonly colour = input<CardColour | 'another' | null>(null);
  readonly large = input(false, { transform: booleanAttribute });
  readonly name = input('');
  readonly last4 = input('');
  readonly line = input('');
  protected readonly digits = computed(() => this.last4().padEnd(4, '•'));
}
