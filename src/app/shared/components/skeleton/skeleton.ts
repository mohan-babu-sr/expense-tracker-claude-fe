import { Component, computed, input } from '@angular/core';

export type SkeletonVariant = 'dashboard' | 'hero-list' | 'list' | 'cards';

/**
 * Loading placeholder (R36 AC1, design §19.5): grey shapes in the page's own layout while its first data loads,
 * instead of an empty page. Shimmers unless the device asks for reduced motion. Hidden from screen readers — the
 * global progress bar already says "Loading".
 *
 *   <app-skeleton variant="dashboard" />   Home (v17.0): hero + folded Get started + a list card + a bars card
 *   <app-skeleton variant="hero-list" [count]="4" />  hero card + a titled list card, e.g. Upcoming, Budgets, Plan
 *   <app-skeleton variant="list" />         rows (avatar + two lines + amount), e.g. Expenses, Upcoming
 *   <app-skeleton variant="cards" [count]="3" />  stacked cards, e.g. Budgets, Plan tabs
 */
@Component({
  selector: 'app-skeleton',
  standalone: false,
  templateUrl: './skeleton.html',
  styleUrl: './skeleton.scss',
  host: { 'aria-hidden': 'true', class: 'skeleton' },
})
export class Skeleton {
  readonly variant = input<SkeletonVariant>('list');
  readonly count = input(6);
  protected readonly items = computed(() => Array.from({ length: this.count() }, (_, i) => i));
}
