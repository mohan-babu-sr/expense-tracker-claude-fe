import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PlanNumbers } from '../../models';
import { MONEY_MASK, amountsHidden, maskedMoney } from '../../utils/privacy';

type SegmentKey = 'regular' | 'limits' | 'savings';

/**
 * The month's plan as a visual summary (R19 AC1–AC2; v5.1 look — R21 AC11, design §13.8), Plan → Month:
 *
 *   PLANNED SAVINGS
 *   ₹47,000  of ₹1,20,000 salary
 *   [███ regular ███|▓▓ limits ▓▓|░░░ savings ░░░]   ← one bar = how the salary splits
 *   ● Regular ₹38,000  ● Limits ₹35,000  ● Savings ₹47,000
 *   Actual savings so far  ₹52,000  (↑ ₹5,000 above plan)
 *
 * The bar is plain CSS: each segment's flex-grow is its amount. When regular + limits exceed the salary, the bar
 * shows just those two and a line says by how much (words + icon, never colour alone — NFR5).
 */
@Component({
  selector: 'app-plan-summary',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './plan-summary.html',
  styleUrl: './plan-summary.scss',
})
export class PlanSummary {
  readonly plan = input.required<PlanNumbers>();
  /**
   * R22: the Plan page's salary privacy screen is on → "of ₹ •••• salary"; v13.5 (AC5): planned / actual savings,
   * the split bar and the over-salary amount are hidden too (each gives the salary total away).
   */
  readonly hideSalary = input(false);

  protected readonly missingNames = computed(() => this.plan().missing.map((u) => u.name).join(', '));
  protected readonly actualLabel = computed(() => (this.plan().finished ? 'Actual savings' : 'Actual savings so far'));

  /** Bar segments with a positive amount, in salary order: regular → limits → savings. */
  protected readonly segments = computed(() => {
    const p = this.plan();
    const all: { key: SegmentKey; value: number }[] = [
      { key: 'regular', value: p.regularTotal },
      { key: 'limits', value: p.limitsTotal },
      { key: 'savings', value: Math.max(0, p.planned) },
    ];
    return all.filter((s) => s.value > 0);
  });

  /** Screen-reader text for the bar (it is drawn, not written). */
  protected readonly splitLabel = computed(() => {
    const p = this.plan();
    const pct = (n: number) => (p.salaryTotal > 0 ? Math.round((n / p.salaryTotal) * 100) : 0);
    return p.salaryTotal > 0
      ? `Salary split: regular ${pct(p.regularTotal)}%, limits ${pct(p.limitsTotal)}%, savings ${Math.max(0, pct(p.planned))}%`
      : 'No salary entered yet';
  });

  /**
   * Actual vs plan: unspent limit money raises it, overspending lowers it (R19 AC2).
   * v17.2 (R77 AC5): while salaries or all amounts are hidden the pill is neutral (no green / red) and masked —
   * colour only once the numbers are shown.
   */
  protected readonly vsPlan = computed(() => {
    const p = this.plan();
    const diff = Math.round((p.actual - p.planned) * 100) / 100;
    const fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    if (diff === 0) return { cls: 'even', icon: 'check', text: 'On plan' };
    if (this.hideSalary() || amountsHidden()) {
      return { cls: 'even', icon: diff > 0 ? 'arrow_upward' : 'arrow_downward', text: `${MONEY_MASK} ${diff > 0 ? 'above' : 'below'} plan` };
    }
    return diff > 0
      ? { cls: 'up', icon: 'arrow_upward', text: `${maskedMoney(() => fmt.format(diff))} above plan` }
      : { cls: 'down', icon: 'arrow_downward', text: `${maskedMoney(() => fmt.format(-diff))} below plan` };
  });
}
