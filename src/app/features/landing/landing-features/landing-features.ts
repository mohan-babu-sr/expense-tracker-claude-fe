import { Component, signal } from '@angular/core';
import { rupees } from '../rupees';

interface Budget {
  name: string;
  spent: number;
  limit: number;
  percent: number;
  status: 'ok' | 'warn' | 'over';
  icon: string;
  word: string;
}

const budget = (name: string, spent: number, limit: number): Budget => {
  const percent = Math.round((spent / limit) * 100);
  const [status, icon, word] =
    percent > 100 ? (['over', 'error', 'Over'] as const) : percent >= 80 ? (['warn', 'warning', 'Close'] as const) : (['ok', 'check_circle', 'On track'] as const);
  return { name, spent, limit, percent, status, icon, word };
};

/** Four features with example cards (R113 AC5). The bills can be ticked, on this page only (AC7). */
@Component({
  selector: 'app-landing-features',
  standalone: false,
  templateUrl: './landing-features.html',
  styleUrl: './landing-features.scss',
})
export class LandingFeatures {
  protected readonly rupees = rupees;
  protected readonly people = [
    { name: 'Asha', count: 8, spent: 17_540, member: 1 },
    { name: 'Ravi', count: 7, spent: 14_190, member: 5 },
  ];
  protected readonly budgets = [budget('Groceries', 9_970, 14_000), budget('Food', 5_920, 7_000), budget('Shopping', 5_900, 7_500)];
  protected readonly bills = [
    { name: 'Internet', due: 'Due tomorrow', amount: 999 },
    { name: 'Car insurance', due: 'Due in 3 days', amount: 8_400 },
    { name: 'School fees', due: 'Due 5 January', amount: 24_000 },
  ];
  protected readonly months = [
    { name: 'November', planned: 25_000, saved: 27_400 },
    { name: 'October', planned: 25_000, saved: 22_100 },
  ];
  protected readonly done = signal<ReadonlySet<string>>(new Set());

  protected tick(name: string): void {
    this.done.update((done) => {
      const next = new Set(done);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  }
}
