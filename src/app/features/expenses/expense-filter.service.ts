import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { BehaviorSubject, Observable, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { GroupService } from '../../core/services/group.service';
import { CountedFilter, Expense, ExpenseFilter } from '../../shared/models';
import { currentMonth } from '../../shared/utils/date.utils';
import { readPayKey } from '../../shared/utils/payment-key';

/** R6 AC1 / AC4: the default is "this month, no other filters". */
export const defaultFilter = (): ExpenseFilter => ({ month: currentMonth() });

/** True when the filter is the default (nothing to clear, no chips). */
export function isDefaultFilter(f: ExpenseFilter): boolean {
  return countActiveFilters(f) === 0;
}

/** Number of active (non-default) filters — the badge on the mobile "Filters" button. */
export function countActiveFilters(f: ExpenseFilter): number {
  let n = 0;
  if (f.from || f.to) n++;
  else if (f.month && (f.labelId || f.month !== currentMonth())) n++; // with a label, all dates is the start
  if (f.labelId) n++;
  if (f.categoryIds?.length) n++;
  if (f.paymentMethod) n++;
  if (f.userId) n++;
  if (f.q?.trim()) n++;
  if (f.counted && f.counted !== 'all') n++;
  return n;
}

/** Drops empty values; a date range always replaces the month (they're mutually exclusive). */
function normalize(f: ExpenseFilter): ExpenseFilter {
  const out: ExpenseFilter = {};
  if (f.from || f.to) {
    if (f.from) out.from = f.from;
    if (f.to) out.to = f.to;
  } else if (f.month || !f.labelId) {
    out.month = f.month ?? currentMonth(); // v22.0 (R114 AC6): a label alone = all dates
  }
  if (f.labelId) out.labelId = f.labelId;
  if (f.categoryIds?.length) out.categoryIds = [...f.categoryIds];
  if (f.cardId) out.cardId = f.cardId;
  if (f.cardId) out.paymentMethod = 'Card';
  else if (f.paymentMethod) out.paymentMethod = f.paymentMethod;
  if (f.userId) out.userId = f.userId;
  if (f.q?.trim()) out.q = f.q.trim();
  if (f.counted === 'yes' || f.counted === 'no') out.counted = f.counted; // 'all' is the default → left out
  return out;
}

/**
 * Current expense filters (design §4 "State: plain services + RxJS", R6).
 * A BehaviorSubject holds the value; the page subscribes and re-fetches on every change.
 * The filter bar, mobile bottom sheet and chips all read and write through this service,
 * so they always agree.
 *
 * providedIn 'root' (code still lives in the lazy expenses chunk): the bottom sheet is created
 * by MatBottomSheet's root injector, which can't see services provided by a lazy module. Bonus:
 * filters survive navigating to another page and back.
 */
@Injectable({ providedIn: 'root' })
export class ExpenseFilterService {
  private readonly subject = new BehaviorSubject<ExpenseFilter>(defaultFilter());
  private readonly userMe = inject(AuthService).userMe;
  private readonly accountId = computed(() => this.userMe()?.user.id ?? null);
  private readonly excludedId = inject(GroupService).excludedCategoryId;
  /**
   * R6 AC1 v13.4 (FLOW-EXP-004): false while the month is still the automatic "this month" — then it follows the
   * calendar (`followCurrentMonth`). Any month / range / link the user chose sets it.
   */
  private monthChosen = false;

  constructor() {
    // Filters hold member ids, so a different account on this browser starts from the default.
    // Only on a real CHANGE: an effect also runs once at creation, and that first run would wipe a
    // dashboard link (R36 AC2) applied by the Expenses page that created this service.
    let lastAccount: string | null | undefined;
    effect(() => {
      const id = this.accountId();
      untracked(() => {
        if (lastAccount !== undefined && id !== lastAccount) this.clear();
        lastAccount = id;
      });
    });

    // R42 AC6: the Counted filter only exists while a category is left out — when it goes (none, or the
    // owner turned R43 AC1 off), a leftover "Not counted" filter would hide rows for no visible reason.
    const excluded = inject(GroupService).excludedCategoryId;
    effect(() => {
      if (excluded()) return;
      untracked(() => {
        if (this.value.counted) this.setCounted('all');
      });
    });
  }

  /** Emits only real changes (compared by value), so the list isn't re-fetched needlessly. */
  readonly filter$: Observable<ExpenseFilter> = this.subject.pipe(
    distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
  );

  /** How many expenses the page found with it; null while it loads (v24.0, design §78.6). */
  readonly found = signal<number | null>(null);

  get value(): ExpenseFilter {
    return this.subject.value;
  }

  private set(f: ExpenseFilter): void {
    this.subject.next(normalize(f));
  }

  setMonth(month: string): void {
    this.monthChosen = true;
    const { from, to, ...rest } = this.value;
    this.set({ ...rest, month });
  }

  setRange(from: string, to: string): void {
    this.monthChosen = true;
    const { month, ...rest } = this.value;
    this.set({ ...rest, from, to });
  }

  /** v22.0 (R114 AC6): a label shows all dates; a month chosen after that narrows it. */
  setLabel(labelId: string | undefined): void {
    if (labelId === this.value.labelId) return;
    const { month, from, to, ...rest } = this.value;
    this.set(labelId ? { ...rest, labelId } : { ...this.value, labelId });
  }

  /** Back to where the list starts: all dates with a label, else the current month. */
  resetPeriod(): void {
    const { month, from, to, ...rest } = this.value;
    this.set(rest);
  }

  setCategories(categoryIds: string[]): void {
    this.set({ ...this.value, categoryIds });
  }

  /** v26.0: "UPI", "Card", or one card (`payKey`). */
  setPayment(key: string | undefined): void {
    const { paymentMethod, cardId } = readPayKey(key ?? '');
    this.set({ ...this.value, paymentMethod: paymentMethod ?? undefined, cardId: cardId ?? undefined });
  }

  setUser(userId: string | undefined): void {
    this.set({ ...this.value, userId });
  }

  setSearch(q: string): void {
    this.set({ ...this.value, q });
  }

  /** R42 AC6 (v12): All / Counted / Not counted. */
  setCounted(counted: CountedFilter): void {
    this.set({ ...this.value, counted });
  }

  /**
   * R36 AC2 / AC4: a link from the dashboard ("Food in Dec", "3 Dec") shows exactly that — any older filters
   * (search, member…) are dropped so they can't hide the rows, and it's ONE emit, so ONE fetch.
   */
  applyLink(link: { month?: string; date?: string; categoryId?: string; counted?: CountedFilter; labelId?: string; userId?: string; cardId?: string; from?: string; to?: string }): void {
    this.monthChosen = true;
    const f: ExpenseFilter = link.date ? { from: link.date, to: link.date } : link.from && link.to ? { from: link.from, to: link.to } : { month: link.month ?? (link.labelId ? undefined : currentMonth()) };
    if (link.labelId) f.labelId = link.labelId;
    if (link.categoryId) f.categoryIds = [link.categoryId];
    if (link.userId) f.userId = link.userId; // v23.3: Home's Spent by member
    if (link.cardId) f.cardId = link.cardId; // v26.0: a card's bill
    if (link.counted) f.counted = link.counted; // R42 AC8: the hero's "+ ₹X not counted" link
    this.set(f);
  }

  /** v18.0 (R85 AC5): "Clear these" in the laptop's panel — one emit, so one fetch. */
  clearPanel(withCategories: boolean): void {
    const { paymentMethod, cardId, userId, counted, categoryIds, labelId, ...rest } = this.value;
    this.set(withCategories ? rest : { ...rest, categoryIds });
  }

  /** v24.0 (design §78.6): Clear in the sheet; the search box is not in it. */
  clearButSearch(): void {
    this.monthChosen = false;
    this.set({ ...defaultFilter(), q: this.value.q });
  }

  /** R6 AC4: back to the current month with nothing else. */
  clear(): void {
    this.monthChosen = false;
    this.set(defaultFilter());
  }

  /** R1 AC3 v13.4 (FLOW-EXP-003): "Show" on "Expense added to November" — that month, nothing else. */
  showMonth(month: string): void {
    this.monthChosen = true;
    this.set({ month });
  }

  /**
   * R6 AC1 v13.4 (FLOW-EXP-004): the app stayed open into a new month → an untouched default month moves on.
   * Called when the Expenses page is shown.
   */
  followCurrentMonth(): void {
    const now = currentMonth();
    if (!this.monthChosen && this.value.month && this.value.month !== now) this.set({ ...this.value, month: now });
  }

  /** Would this expense be in the list with the current filters? Same rules as the server's list filter. */
  matches(e: Expense): boolean {
    const f = this.value;
    if (f.month && !e.date.startsWith(f.month)) return false;
    if (f.from && e.date < f.from) return false;
    if (f.to && e.date > f.to) return false;
    if (f.categoryIds?.length && !f.categoryIds.includes(e.categoryId)) return false;
    if (f.paymentMethod && e.paymentMethod !== f.paymentMethod) return false;
    if (f.cardId && e.card?.id !== f.cardId) return false;
    if (f.userId && e.userId !== f.userId) return false;
    if (f.labelId && !e.labelIds?.includes(f.labelId)) return false;
    const q = f.q?.trim().toLowerCase();
    if (q && !`${e.note ?? ''} ${e.merchant ?? ''}`.toLowerCase().includes(q)) return false;
    const notCounted = e.categoryId === this.excludedId();
    if (f.counted === 'yes' && notCounted) return false;
    if (f.counted === 'no' && !notCounted) return false;
    return true;
  }
}
