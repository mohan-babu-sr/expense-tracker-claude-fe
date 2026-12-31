import { Component, booleanAttribute, input, output } from '@angular/core';
import { ordinal } from '../../utils/date.utils';

/** The day of a month, 1 to 31, or none (0) (v24.0, design §78.2). */
@Component({
  selector: 'app-day-tiles',
  standalone: false,
  template: `<div class="days" role="group" aria-label="Day of the month">
    @for (d of days; track d.day) {
      <button type="button" class="days__one" [attr.aria-label]="d.name" [attr.aria-pressed]="d.day === value()" (click)="picked.emit(d.day)">{{ d.day }}</button>
    }
    @if (!needed()) {
      <button type="button" class="days__one days__none" [attr.aria-pressed]="!value()" (click)="picked.emit(0)">No fixed day</button>
    }
  </div>`,
  styleUrl: './day-tiles.scss',
})
export class DayTiles {
  readonly value = input(0);
  /** One has to be chosen (a card's bill day). */
  readonly needed = input(false, { transform: booleanAttribute });
  readonly picked = output<number>();
  protected readonly days = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, name: ordinal(i + 1) }));
}
