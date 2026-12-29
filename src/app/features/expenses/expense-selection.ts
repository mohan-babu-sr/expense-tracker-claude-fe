import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { Expense } from '../../shared/models';

/** Change / delete at most this many at once (the server's limit too, R58 AC5). */
const EDIT_MAX = 100;
/** Tick (or untick after Select all) at most this many one by one (the server's limit too, R95). */
export const TICK_MAX = 500;

/** The loaded list: the rows on the screen, and what the whole filter matches. */
interface ShownList {
  items: readonly Expense[];
  total: number;
  /** Sum of all matches, counted or not. */
  amount: number;
}

const add = (list: Iterable<Expense>) => Math.round([...list].reduce((s, e) => s + e.amount * 100, 0)) / 100;

/**
 * What is ticked on the Expenses page (R58; v18.8 R95, design §55.2). Two ways: single expenses, or **all** the filter
 * matches — also on pages not loaded here — without the ones unticked again. Provided by the page.
 */
@Injectable()
export class ExpenseSelection {
  private readonly auth = inject(AuthService);

  /** Set by the page at each load. */
  readonly shown = signal<ShownList>({ items: [], total: 0, amount: 0 });
  private readonly all = signal(false);
  /** The ticked ones; while `all`: the unticked ones. In the order they were tapped. */
  private readonly picked = signal<ReadonlyMap<string, Expense>>(new Map());
  /** Where a Shift+click range starts. */
  private last: string | null = null;

  readonly count = computed(() => (this.all() ? this.shown().total - this.picked().size : this.picked().size));
  readonly amount = computed(() =>
    this.all() ? Math.round((this.shown().amount - add(this.picked().values())) * 100) / 100 : add(this.picked().values()),
  );
  readonly allSelected = computed(() => this.count() > 0 && this.count() === this.shown().total);
  /** The ticked rows on the screen. */
  readonly ids = computed<ReadonlySet<string>>(() => {
    const picked = this.picked();
    return new Set(this.all() ? this.shown().items.filter((e) => !picked.has(e.id)).map((e) => e.id) : picked.keys());
  });

  /** Every selected expense; null when some are on pages not loaded here. */
  readonly rows = computed<readonly Expense[] | null>(() => {
    if (!this.all()) return [...this.picked().values()];
    const { items, total } = this.shown();
    return items.length === total ? items.filter((e) => !this.picked().has(e.id)) : null;
  });

  /** Why Category, Payment, Date and Delete are off (R95 AC4); '' = they work. */
  readonly exportOnly = computed(() => {
    const rows = this.rows();
    if (rows?.some((e) => !this.auth.canChange(e))) return rows.length > EDIT_MAX ? `More than ${EDIT_MAX} can only be exported` : "Others' expenses: only Label and Export";
    if (!rows) return 'Expenses on other pages can only be exported';
    return rows.length > EDIT_MAX ? `More than ${EDIT_MAX} can only be exported` : '';
  });
  /** Label works on everybody's expenses (v22.0, R114 AC7). */
  readonly canLabel = computed(() => (this.rows()?.length ?? Infinity) <= EDIT_MAX);
  private readonly mine = computed(() => {
    const ids = this.ids();
    const rows = this.all() ? this.shown().items.filter((e) => ids.has(e.id)) : [...this.picked().values()];
    return rows.filter((e) => this.auth.canChange(e)).slice(0, EDIT_MAX);
  });
  /** "Keep only mine" helps: something is off, and some of the ticked ones are mine. */
  readonly canKeepMine = computed(() => this.exportOnly() !== '' && this.mine().length > 0);

  /** Tick / untick one; `range` = Shift (table). False = the limit is reached. */
  toggle(e: Expense, range = false): boolean {
    const next = new Map(this.picked());
    const items = this.shown().items;
    if (range && !this.all() && this.last && this.last !== e.id) {
      const [a, b] = [items.findIndex((x) => x.id === this.last), items.findIndex((x) => x.id === e.id)].sort((x, y) => x - y);
      for (const x of items.slice(Math.max(a, 0), b + 1)) if (next.size < TICK_MAX) next.set(x.id, x);
    } else if (!next.delete(e.id)) {
      if (next.size >= TICK_MAX) return false;
      next.set(e.id, e);
    }
    this.last = e.id;
    this.picked.set(next);
    if (this.count() <= 0) this.clear();
    return true;
  }

  /** Everything the filter matches, on all pages (R95 AC3). */
  selectAll(): void {
    this.clear();
    this.all.set(true);
  }

  keepMine(): void {
    const mine = this.mine();
    this.clear();
    this.picked.set(new Map(mine.map((e) => [e.id, e])));
  }

  clear(): void {
    this.all.set(false);
    this.picked.set(new Map());
    this.last = null;
  }

  /** What Export sends besides the filter (R95 AC2); nothing ticked → {}. */
  forExport(): { ids?: string[]; exceptIds?: string[] } {
    const ids = [...this.picked().keys()];
    if (this.all()) return ids.length ? { exceptIds: ids } : {};
    return ids.length ? { ids } : {};
  }
}
