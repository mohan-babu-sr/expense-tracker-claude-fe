import { Component, computed, inject, input, output, signal } from '@angular/core';
import { GroupService } from '../../../core/services/group.service';
import { AuthService } from '../../../core/services/auth.service';
import { BudgetStatus, Category, CategoryAmount, CategoryMemberAmount, MemberBudget } from '../../../shared/models';
import { FORMER_MEMBER } from '../../../shared/utils/former-member';
import { memberColorIndex, memberColorKey } from '../../../shared/utils/member-color';

/** Rows before "2 more", and lines inside an opened person. */
const ROWS_SHOWN = 5;
const SPLIT_SHOWN = 5;

export type SpentBy = 'category' | 'member';
/** The Expenses filter a row leads to. */
export type SpentLink = { category: string } | { member: string };

interface Row {
  key: string;
  name: string;
  amount: number;
  category: Category | null;
  userId: string | null;
  /** For the avatar's letters, also when the row says "You". */
  person: string;
  colour: string;
  /** Rupees over the category's budget. */
  over: number;
  split: { name: string; amount: number }[];
  link: SpentLink | null;
}

/**
 * "Spent by" (R118 AC5, v23.3; R36 AC2–AC3): the month by category or by member, largest first. A tap opens the row: who spent
 * it, or on what; from there to Expenses with that filter.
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
  readonly overBudget = input<BudgetStatus[]>([]);
  readonly show = output<SpentLink>();

  private readonly group = inject(GroupService);
  private readonly me = inject(AuthService).userMe;

  protected readonly tabs: readonly { value: SpentBy; label: string }[] = [
    { value: 'category', label: 'Category' },
    { value: 'member', label: 'Member' },
  ];
  private readonly picked = signal<SpentBy>('category');
  /** By member only means something with two or more people. */
  protected readonly canSplit = computed(() => this.members().length > 1 && this.data().length > 0);
  protected readonly by = computed<SpentBy>(() => (this.canSplit() ? this.picked() : 'category'));
  protected readonly opened = signal('');
  protected readonly all = signal(false);

  private readonly total = computed(() => this.data().reduce((sum, d) => sum + d.amount, 0));

  /** Who spent: a person in this month's list, else "Former member" (one row for all of them). */
  private readonly names = computed(() => {
    const me = this.me()?.user.id;
    return new Map(this.members().map((m) => [m.user.id, m.user.id === me ? 'You' : m.user.name]));
  });

  private readonly categoryRows = computed<Row[]>(() => {
    const over = new Map(this.overBudget().map((b) => [b.category?.id, b.spent - b.budget]));
    return this.data().map(({ category, amount }) => {
      const id = category?.id ?? null;
      const split = this.sum(this.byMember().filter((r) => r.categoryId === id), (r) => this.names().get(r.userId) ?? FORMER_MEMBER);
      return {
        key: `c-${id}`,
        name: category?.name ?? 'Uncategorised',
        amount,
        category,
        userId: null,
        person: '',
        colour: category?.color ?? 'var(--app-muted)',
        over: (id && over.get(id)) || 0,
        split: this.canSplit() ? split : [],
        link: id ? { category: id } : null,
      };
    });
  });

  private readonly memberRows = computed<Row[]>(() => {
    const ids = this.group.members().map((m) => m.id);
    const categories = new Map(this.data().map((d) => [d.category?.id, d.category?.name]));
    const people = new Map<string, CategoryMemberAmount[]>();
    for (const r of this.byMember()) {
      const id = this.names().has(r.userId) ? r.userId : '';
      people.set(id, [...(people.get(id) ?? []), r]);
    }
    return [...people].map(([id, rows]) => ({
      key: `m-${id}`,
      name: this.names().get(id) ?? FORMER_MEMBER,
      amount: rows.reduce((sum, r) => sum + r.amount, 0),
      category: null,
      userId: id,
      person: this.members().find((m) => m.user.id === id)?.user.name ?? FORMER_MEMBER,
      colour: `var(--member-${memberColorKey(memberColorIndex(id, ids))})`,
      over: 0,
      split: this.sum(rows, (r) => categories.get(r.categoryId) ?? 'Uncategorised').slice(0, SPLIT_SHOWN),
      link: id ? { member: id } : null,
    }));
  });

  private readonly sorted = computed(() =>
    [...(this.by() === 'category' ? this.categoryRows() : this.memberRows())].sort((a, b) => b.amount - a.amount),
  );
  protected readonly rows = computed(() => {
    const top = this.sorted()[0]?.amount || 1;
    const shown = this.all() ? this.sorted() : this.sorted().slice(0, ROWS_SHOWN);
    return shown.map((r) => ({ ...r, width: (r.amount / top) * 100, pct: this.total() ? Math.round((r.amount / this.total()) * 100) : 0 }));
  });
  protected readonly more = computed(() => this.sorted().length - ROWS_SHOWN);

  protected pick(by: SpentBy): void {
    this.picked.set(by);
    this.opened.set('');
    this.all.set(false);
  }

  protected toggle(key: string): void {
    this.opened.update((open) => (open === key ? '' : key));
  }

  /** Amounts added up per name, largest first. */
  private sum(rows: CategoryMemberAmount[], name: (r: CategoryMemberAmount) => string): { name: string; amount: number }[] {
    const sums = new Map<string, number>();
    for (const r of rows) sums.set(name(r), (sums.get(name(r)) ?? 0) + r.amount);
    return [...sums].map(([n, amount]) => ({ name: n, amount: Math.round(amount * 100) / 100 })).sort((a, b) => b.amount - a.amount);
  }
}
