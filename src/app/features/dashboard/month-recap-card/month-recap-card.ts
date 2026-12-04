import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { celebrateOnce } from '../../../shared/utils/motion';
import { MonthRecap } from '../../../shared/models';
import { addMonths, monthToDate } from '../../../shared/utils/date.utils';

const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' });
const monthShort = new Intl.DateTimeFormat('en-IN', { month: 'short' });

/**
 * Dashboard "November recap" (R32 AC1–AC2, design §18.7): last month in one glance — spent (+ change vs the month
 * before), saved / short (plan months only), top category, and who / what ended over budget. Never salaries.
 * The page decides when it shows (current month, days 1–7, not dismissed); ✕ only tells the page.
 */
@Component({
  selector: 'app-month-recap-card',
  standalone: false,
  templateUrl: './month-recap-card.html',
  styleUrl: './month-recap-card.scss',
})
export class MonthRecapCard {
  readonly recap = input.required<MonthRecap>();
  readonly dismiss = output<void>();

  /** "November recap". */
  protected readonly title = computed(() => `${monthName.format(monthToDate(this.recap().month))} recap`);

  /** "↑ 15% vs Oct" / "↓ 8% vs Oct" / "Same as Oct" — arrow + words, never colour alone (NFR5). */
  protected readonly change = computed(() => {
    const { changePct, month } = this.recap();
    if (changePct === null) return null;
    const prev = monthShort.format(monthToDate(addMonths(month, -1)));
    if (changePct === 0) return { text: `Same as ${prev}`, up: false };
    return { text: `${changePct > 0 ? '↑' : '↓'} ${Math.abs(changePct)}% vs ${prev}`, up: changePct > 0 };
  });

  /** "Food budget, Overall budget · Abhinaya" — empty string when nothing ended over. */
  protected readonly overText = computed(() => {
    const { overBudget, overMembers } = this.recap();
    return [...overBudget, ...overMembers].join(', ');
  });

  /** R38 AC3: a month that ended with nothing over budget → confetti, once per recap month on this device. */
  protected readonly celebrate = signal(false);

  constructor() {
    effect(() => {
      const r = this.recap();
      const under = !this.overText();
      untracked(() => {
        if (under && celebrateOnce(`recap:${r.month}`)) this.celebrate.set(true);
      });
    });
  }
}
