import { Component, signal } from '@angular/core';
import { rollNumber } from '../../../shared/public/roll-number';
import { rupees } from '../rupees';

const budget = (name: string, spent: number, limit: number) => ({ name, spent, limit, percent: Math.round((spent / limit) * 100) });

/** Five features with example cards (R113 AC5; v26.1 R125 AC10). Approve and the bills can be tried, on this page only (AC7). */
@Component({
  selector: 'app-landing-features',
  standalone: false,
  templateUrl: './landing-features.html',
  styleUrl: './landing-features.scss',
})
export class LandingFeatures {
  protected readonly rupees = rupees;
  protected readonly people = [
    { name: 'Asha', count: 8, spent: 17_540, member: 0 },
    { name: 'Ravi', count: 7, spent: 14_190, member: 1 },
  ];
  protected readonly budgets = [budget('Groceries', 9_970, 14_000), budget('Food', 5_920, 7_000)];
  protected readonly bills = [
    { name: 'Internet', due: 'Due tomorrow', amount: 999 },
    { name: 'Car insurance', due: 'Due in 3 days', amount: 8_400 },
    { name: 'School fees', due: 'Due in 6 days', amount: 24_000 },
  ];
  protected readonly chart = [38, 52, 46, 64, 58, 74, 90];
  protected readonly joined = signal(false);
  protected readonly done = signal<ReadonlySet<string>>(new Set());
  protected readonly goal = signal(150_000);

  protected tick(name: string): void {
    this.done.update((done) => {
      const next = new Set(done);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  }

  /** The goal's amount runs up when its card comes into view. */
  protected run(): void {
    rollNumber(0, 150_000, 1400, (n) => this.goal.set(n));
  }
}
