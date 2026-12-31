import { Component, computed, effect, signal, untracked } from '@angular/core';
import { rollNumber } from '../../../shared/public/roll-number';
import { rupees } from '../rupees';

type Part = 'salaries' | 'regular' | 'spending';

/** "Your whole month in one simple sum" (R113 AC5, AC7): three sliders and what is left; v26.1 (R125 AC9): as a ring. Nothing is saved or sent. */
@Component({
  selector: 'app-landing-month',
  standalone: false,
  templateUrl: './landing-month.html',
  styleUrl: './landing-month.scss',
})
export class LandingMonth {
  protected readonly sliders: readonly { key: Part; label: string; min: number; max: number }[] = [
    { key: 'salaries', label: 'Salaries together', min: 20_000, max: 400_000 },
    { key: 'regular', label: 'Regular payments', min: 0, max: 200_000 },
    { key: 'spending', label: 'What you spend', min: 0, max: 200_000 },
  ];
  protected readonly values = signal<Record<Part, number>>({ salaries: 120_000, regular: 45_000, spending: 50_000 });
  protected readonly rupees = rupees;

  protected readonly result = computed(() => {
    const { salaries, regular, spending } = this.values();
    const saved = salaries - regular - spending;
    const all = Math.max(salaries, regular + spending);
    let from = 0;
    const arc = (part: string, text: string, value: number) => {
      const amount = Math.max(value, 0);
      const percent = (amount / all) * 100;
      from += percent;
      return { part, text, amount, percent, from: from - percent };
    };
    return {
      saved,
      title: saved < 0 ? 'You are short this month' : 'You save this month',
      hint:
        saved < 0
          ? 'Lower your spending or regular payments to fit your salaries.'
          : saved === 0
            ? 'Everything is used up.'
            : `That is ${Math.round((saved / salaries) * 100)}% of your salaries, or ${rupees(saved * 12)} in a year.`,
      arcs: [arc('regular', 'Regular payments', regular), arc('spending', 'Spending', spending), arc('saved', 'Saved', saved)],
    };
  });

  /** The amount on its way to the new one. */
  protected readonly shown = signal(25_000);
  protected readonly said = signal('');

  constructor() {
    let first = true;
    effect((onCleanup) => {
      const { title, saved, hint } = this.result();
      if (first) return void (first = false);
      onCleanup(rollNumber(untracked(this.shown), Math.abs(saved), 350, (n) => this.shown.set(n)));
      const rest = setTimeout(() => this.said.set(`${title}: ${rupees(Math.abs(saved))}. ${hint}`), 400);
      onCleanup(() => clearTimeout(rest));
    });
  }

  protected change(key: Part, event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.values.update((values) => ({ ...values, [key]: value }));
  }
}
