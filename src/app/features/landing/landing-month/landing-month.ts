import { Component, computed, signal } from '@angular/core';
import { rupees } from '../rupees';

type Part = 'salaries' | 'regular' | 'spending';

/** "Your whole month in one simple sum" (R113 AC5, AC7): three sliders and what is left. Nothing is saved or sent. */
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
    const share = (value: number) => (Math.max(value, 0) / all) * 100;
    return {
      title: saved < 0 ? 'You are short this month' : 'You save this month',
      amount: rupees(Math.abs(saved)),
      hint:
        saved < 0
          ? 'Lower your spending or regular payments to fit your salaries.'
          : saved === 0
            ? 'Everything is used up.'
            : `That is ${Math.round((saved / salaries) * 100)}% of your salaries, or ${rupees(saved * 12)} in a year.`,
      bars: [
        { part: 'regular', percent: share(regular) },
        { part: 'spending', percent: share(spending) },
        { part: 'saved', percent: share(saved) },
      ].filter((bar) => bar.percent > 0),
    };
  });

  protected change(key: Part, event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    this.values.update((values) => ({ ...values, [key]: value }));
  }
}
