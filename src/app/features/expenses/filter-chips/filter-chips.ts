import { Component, inject, input, output } from '@angular/core';
import { MatChipListboxChange } from '@angular/material/chips';
import { FilterGroup, FilterGroups } from '../filter-groups';

/** The "Any" / "Everyone" chip. A word, not null: a chip without a value falls back to its text. */
const ANY = 'any';

/** One filter as pills (v24.0, design §78.6). Category allows several; in the others `picked` tells that one was chosen. */
@Component({
  selector: 'app-filter-chips',
  standalone: false,
  templateUrl: './filter-chips.html',
  styleUrl: './filter-chips.scss',
})
export class FilterChips {
  private readonly filters = inject(FilterGroups);
  readonly group = input.required<FilterGroup>();
  readonly picked = output();
  protected readonly ANY = ANY;

  protected choose(e: MatChipListboxChange): void {
    const { id } = this.group();
    if (id === 'category') return this.filters.choose(id, e.value ?? []);
    // The chosen chip again un-chooses it (Material gives undefined): that means "any", and the "any" chip must then look
    // chosen even when the filter itself didn't change (so the [value] binding has nothing new to write).
    if (e.value === undefined) e.source.value = ANY;
    this.filters.choose(id, e.value === undefined || e.value === ANY ? [] : [e.value]);
    this.picked.emit();
  }
}
