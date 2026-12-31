import { Component, booleanAttribute, computed, input } from '@angular/core';
import { edgeOf, hexOf, inkOn } from '../../utils/card-colours';

/**
 * A card as a picture (v26.0, design §81.6). Small: in a row, only its colour. `large`: with name, last 4 digits and a line below.
 * Somebody else's card (`null`) is grey, whatever colour they gave it; "another" is the card that isn't saved here.
 */
@Component({
  selector: 'app-card-picture',
  standalone: false,
  template: `<span class="card" [class]="edge() ? 'card card--' + edge() : 'card'" [class.card--large]="large()" [style.--card]="hex()" [style.--card-ink]="ink()">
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
  /** v26.2 (R128): a ready colour, `#rrggbb`, "another", or null. */
  readonly colour = input<string | null>(null);
  readonly large = input(false, { transform: booleanAttribute });
  readonly name = input('');
  readonly last4 = input('');
  readonly line = input('');
  protected readonly hex = computed(() => hexOf(this.colour() ?? 'shared'));
  protected readonly ink = computed(() => inkOn(this.hex()));
  protected readonly edge = computed(() => edgeOf(this.hex()));
  protected readonly digits = computed(() => this.last4().padEnd(4, '•'));
}
