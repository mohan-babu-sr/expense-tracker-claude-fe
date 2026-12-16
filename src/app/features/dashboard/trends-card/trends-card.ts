import { Component, input, output, signal } from '@angular/core';
import { TabBarItem } from '../../../shared/components/tab-bar/tab-bar';
import { MonthAmount, RunningTotals } from '../../../shared/models';

export type TrendsTab = 'month' | 'months' | 'days';

/** localStorage key — the Trends tab chosen on this device (R75 AC4). */
const TAB_KEY = 'expense-tracker.trends-tab';
const TABS: readonly TabBarItem<TrendsTab>[] = [
  { value: 'month', label: 'This month' },
  { value: 'months', label: '6 months' },
  { value: 'days', label: 'By day' },
];

function storedTab(): TrendsTab {
  try {
    const v = localStorage.getItem(TAB_KEY);
    return v === 'months' || v === 'days' ? v : 'month';
  } catch {
    return 'month'; // storage blocked (private mode) → the default
  }
}

/**
 * v17.0 "Trends" (R75 AC4, design §35.5): one card instead of "This month vs last", "Last 6 months" and "Daily
 * calendar". A segmented tab strip picks the view; only that chart is in the page (`@switch`), so one canvas is drawn.
 */
@Component({
  selector: 'app-trends-card',
  standalone: false,
  templateUrl: './trends-card.html',
  styleUrl: './trends-card.scss',
})
export class TrendsCard {
  /** null = no running totals for this month (yet) — "This month" says so instead of an empty chart. */
  readonly running = input<RunningTotals | null>(null);
  readonly last6Months = input.required<MonthAmount[]>();
  readonly byDay = input.required<{ date: string; amount: number }[]>();
  readonly month = input.required<string>();
  readonly openDay = output<string>();

  protected readonly tabs = TABS;
  protected readonly tab = signal<TrendsTab>(storedTab());

  protected select(value: string): void {
    const tab = value as TrendsTab;
    this.tab.set(tab);
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      // not remembered — still switches
    }
  }
}
