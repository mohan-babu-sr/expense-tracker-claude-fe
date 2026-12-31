import { Component, computed, input } from '@angular/core';

/**
 * v26.1 (R125 AC16, design §82.6): Create account's card that fills in while typing. Decoration: the same words stand in the fields,
 * so screen readers skip it.
 */
@Component({
  selector: 'app-member-card',
  standalone: false,
  templateUrl: './member-card.html',
  styleUrl: './member-card.scss',
  host: { 'aria-hidden': 'true' },
})
export class MemberCard {
  readonly name = input('');
  readonly mobile = input('');
  readonly locked = input(false);
  readonly group = input('');
  readonly code = input('');
  protected readonly shown = computed(() => this.name().trim());
}
