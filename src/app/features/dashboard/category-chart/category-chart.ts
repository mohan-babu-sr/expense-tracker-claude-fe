import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { CategoryAmount, CategoryMemberAmount, MemberBudget } from '../../../shared/models';
import { GroupService } from '../../../core/services/group.service';
import { memberColorIndex } from '../../../shared/utils/member-color';
import { formatInr, resolveThemeColor } from '../chart-utils';

export interface MemberSlice {
  userId: string;
  name: string;
  amount: number;
  /** Share of the category, 0–100 (segment width inside the bar). */
  pct: number;
  colour: number;
}

export interface MemberRow {
  categoryId: string | null;
  name: string;
  amount: number;
  /** Bar length vs the largest category, 0–100 — rows compare with each other. */
  scale: number;
  slices: MemberSlice[];
}

/**
 * "Spending by category" for the selected month.
 * - All (R7 AC2): doughnut, slice colours = each category's own colour. The legend is our own list of BUTTONS
 *   (not Chart.js's canvas legend): readable text for screen readers (NFR5), keyboard-reachable, and a click
 *   opens Expenses instead of Chart.js's default "hide this slice" (R36 AC2).
 * - By member (R36 AC3): one CSS stacked bar per category, split by who spent it; names + amounts as text.
 */
@Component({
  selector: 'app-category-chart',
  standalone: false,
  templateUrl: './category-chart.html',
  styleUrl: './category-chart.scss',
})
export class CategoryChart {
  readonly data = input.required<CategoryAmount[]>();
  readonly byMember = input<CategoryMemberAmount[]>([]);
  readonly members = input<MemberBudget[]>([]);
  /** Category id tapped (slice, legend item or member bar) → the page opens Expenses (R36 AC2). */
  readonly openCategory = output<string>();

  /** v11 (R41 AC1): colour = place in the group's A–Z list — the same as the member's avatar everywhere. */
  private readonly group = inject(GroupService);
  private readonly groupIds = computed(() => this.group.members().map((m) => m.id));

  protected readonly view = signal<'all' | 'member'>('all');
  /** A split by member only means something with two or more members. */
  protected readonly canSplit = computed(() => this.members().length > 1 && this.data().length > 0);
  protected readonly showMembers = computed(() => this.canSplit() && this.view() === 'member');

  protected readonly total = computed(() => this.data().reduce((s, d) => s + d.amount, 0));

  /** Members in a fixed order (as the API lists them) so each keeps one colour; former members last. */
  protected readonly legend = computed(() => {
    const known = this.members().map((m) => ({ userId: m.user.id, name: m.user.name, colour: memberColorIndex(m.user.id, this.groupIds()) }));
    const spenders = new Set(this.byMember().map((r) => r.userId));
    const list = known.filter((m) => spenders.has(m.userId));
    if ([...spenders].some((id) => !known.some((m) => m.userId === id))) {
      list.push({ userId: '', name: 'Former member', colour: -1 });
    }
    return list;
  });

  protected readonly memberRows = computed<MemberRow[]>(() => {
    const names = new Map(this.members().map((m) => [m.user.id, { name: m.user.name, colour: memberColorIndex(m.user.id, this.groupIds()) }]));
    const max = Math.max(...this.data().map((d) => d.amount), 0);
    return this.data().map((d) => {
      const id = d.category?.id ?? null;
      // Removed members' rows are merged into one "Former member" slice.
      const byUser = new Map<string, MemberSlice>();
      for (const r of this.byMember()) {
        if (r.categoryId !== id) continue;
        const who = names.get(r.userId);
        const key = who ? r.userId : '';
        const slice = byUser.get(key) ?? {
          userId: key,
          name: who?.name ?? 'Former member',
          amount: 0,
          pct: 0,
          colour: who?.colour ?? -1,
        };
        slice.amount += r.amount;
        byUser.set(key, slice);
      }
      const slices = [...byUser.values()]
        .map((s) => ({ ...s, amount: Math.round(s.amount * 100) / 100, pct: d.amount ? (s.amount / d.amount) * 100 : 0 }))
        .sort((a, b) => b.amount - a.amount);
      return { categoryId: id, name: d.category?.name ?? 'Uncategorised', amount: d.amount, scale: max ? (d.amount / max) * 100 : 0, slices };
    });
  });

  protected readonly chartData = computed<ChartConfiguration<'doughnut'>['data']>(() => ({
    labels: this.data().map((d) => d.category?.name ?? 'Uncategorised'),
    datasets: [
      {
        data: this.data().map((d) => d.amount),
        backgroundColor: this.data().map((d) => d.category?.color ?? resolveThemeColor('--mat-sys-outline')),
        borderColor: resolveThemeColor('--mat-sys-surface-container-low', '#fff'),
        borderWidth: 2,
        hoverOffset: 6,
      },
    ],
  }));

  protected readonly options: ChartConfiguration<'doughnut'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    // R36 AC2: a slice opens that category's expenses; pointer cursor shows it's tappable.
    onClick: (_event, elements) => {
      const i = elements[0]?.index;
      if (i !== undefined) this.open(this.data()[i]?.category?.id);
    },
    onHover: (event, elements) => {
      const canvas = event.native?.target as HTMLElement | undefined;
      if (canvas) canvas.style.cursor = elements.length ? 'pointer' : 'default';
    },
    plugins: {
      legend: { display: false }, // our own button legend below the chart
      tooltip: {
        callbacks: {
          label: (ctx) => ` ${ctx.label}: ${formatInr(ctx.parsed)} (${this.percent(ctx.parsed)}%)`,
        },
      },
    },
  };

  protected percent(amount: number): number {
    return this.total() ? Math.round((amount / this.total()) * 100) : 0;
  }

  protected open(categoryId: string | null | undefined): void {
    if (categoryId) this.openCategory.emit(categoryId);
  }

  /** Screen-reader text for one member bar: "Food ₹1,200: Mohan ₹800, Abhi ₹400". */
  protected rowLabel(row: MemberRow): string {
    const parts = row.slices.map((s) => `${s.name} ${formatInr(s.amount)}`).join(', ');
    return `${row.name} ${formatInr(row.amount)}: ${parts}. Show these expenses`;
  }
}
