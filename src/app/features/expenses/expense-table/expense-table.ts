import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { AuthService } from '../../../core/services/auth.service';
import { LayoutService } from '../../../core/services/layout.service';
import { LabelService } from '../../../core/services/label.service';
import { GroupService } from '../../../core/services/group.service';
import { Expense } from '../../../shared/models';
import { addDaysIso, fromIsoDate, todayIso } from '../../../shared/utils/date.utils';
import { fullPrice } from '../../../shared/utils/refund';
import { payerName } from '../../../shared/utils/former-member';

/** R34: a "Wed, 3 Dec · ₹1,250" row before each day's expenses. */
interface DayRow {
  kind: 'day';
  date: string;
  label: string;
  total: number;
}
type TableRow = DayRow | Expense;

const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const dayYearFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Laptop expense table with server-side pagination (R2 AC1/AC2, NFR1).
 * Purely presentational: the page owns the data and reacts to (page), (edit), (delete), (addAgain).
 * v10.1 (R34, design §19.3): rows are grouped by day under a full-width header with the WHOLE day's total (from the
 * server, so a day that continues on the next page isn't under-counted). The header carries the date, so the
 * separate Date column is gone.
 */
@Component({
  selector: 'app-expense-table',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './expense-table.html',
  styleUrl: './expense-table.scss',
})
export class ExpenseTable {
  readonly expenses = input.required<Expense[]>();
  readonly total = input.required<number>();
  /** R38 AC5: the just-added expense slides in. */
  readonly newId = input<string | null>(null);
  /** 0-based, as MatPaginator uses. */
  readonly pageIndex = input.required<number>();
  readonly pageSize = input.required<number>();
  /** R34 AC2: whole-day totals from the server. */
  readonly dayTotals = input<Record<string, number>>({});
  /** R57 (v14.3): the expense open in the detail panel (highlighted); null = no panel. */
  readonly selectedId = input<string | null>(null);
  /** R58 (v14.3): ticked rows; v18.8 (R95 AC4): anyone's. */
  readonly checkedIds = input<ReadonlySet<string>>(new Set());
  /** The header checkbox: everything the filter matches is ticked / only some. */
  readonly allChecked = input(false);
  readonly someChecked = input(false);

  readonly page = output<PageEvent>();
  readonly edit = output<Expense>();
  readonly delete = output<Expense>();
  /** R33 AC4. */
  readonly addAgain = output<Expense>();
  /** R57 AC1 / AC3: a row clicked, Enter on it, or ↑ / ↓ while the panel is open → show it in the panel. */
  readonly open = output<Expense>();
  /** R57 AC3: Esc on a row while the panel is open. */
  readonly closePanel = output<void>();
  /** R58 AC1: a row's checkbox — `range` = Shift was held (select everything from the last ticked row). */
  readonly toggleCheck = output<{ expense: Expense; range: boolean }>();
  /** R58 AC1: the header checkbox — all expenses, also on the other pages (R95 AC3), or none. */
  readonly checkAll = output<boolean>();

  /** v11 (R41 AC2): what first (category + merchant), then who, how, how much. */
  protected readonly fullPrice = fullPrice;
  private readonly allColumns = ['select', 'description', 'user', 'paymentMethod', 'amount', 'actions'];
  private readonly layout = inject(LayoutService);
  /** R57 AC1: with the panel open the table is narrower — Method goes (the panel shows it), and so does the note. v19.2: also on
   *  narrow laptops; left out here, not hidden by CSS, or the day total would stand beside its column. */
  protected readonly columns = computed(() =>
    this.selectedId() || this.layout.isNarrowLaptop() ? this.allColumns.filter((c) => c !== 'paymentMethod') : this.allColumns,
  );
  /** Day header row: date over description…method, total under Amount, nothing under the actions (v13.4). */
  protected readonly dayColumns = ['dayLabel', 'dayTotal', 'dayEnd'];
  protected readonly pageSizeOptions = [10, 25, 50];
  /** R23: Edit/Delete only on the signed-in member's own expenses; others get a lock that opens them read-only. */
  protected readonly auth = inject(AuthService);
  protected readonly payerName = payerName; // v17.5 (R80 AC2)
  /** R42 AC5 (v12): which rows are "not counted". */
  protected readonly group = inject(GroupService);
  private readonly labels = inject(LabelService);
  /** v22.0 (R114 AC5). */
  protected readonly labelNames = (e: Expense): string => this.labels.of(e.labelIds).map((l) => l.name).join(', ');
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  /** Expenses arrive newest first, so a day header goes before the first row of each new date. */
  protected readonly rows = computed<TableRow[]>(() => {
    const today = todayIso();
    const yesterday = addDaysIso(today, -1);
    const totals = this.dayTotals();
    const out: TableRow[] = [];
    let current = null as DayRow | null; // cast: a plain `= null` makes TS narrow it to null inside the loop
    for (const e of this.expenses()) {
      if (current?.date !== e.date) {
        const d = fromIsoDate(e.date);
        const label =
          e.date === today
            ? 'Today'
            : e.date === yesterday
              ? 'Yesterday'
              : (e.date.slice(0, 4) === today.slice(0, 4) ? dayFmt : dayYearFmt).format(d);
        current = { kind: 'day', date: e.date, label, total: totals[e.date] ?? 0 };
        out.push(current);
      }
      // Older server without dayTotals: fall back to the sum of the rows on this page.
      if (totals[e.date] === undefined) current.total = Math.round((current.total + e.amount) * 100) / 100;
      out.push(e);
    }
    return out;
  });

  /**
   * Shift held when the checkbox is pressed. Read on pointerdown: mat-checkbox emits (change) from inside the input's
   * own click handler, before a (click) on the host would see the event. Space on a focused box = no range.
   */
  private shiftClick = false;
  protected noteShift(event: PointerEvent): void {
    this.shiftClick = event.shiftKey;
  }
  protected onCheck(e: Expense): void {
    this.toggleCheck.emit({ expense: e, range: this.shiftClick });
    this.shiftClick = false;
  }

  /** R57 AC3: keys on a focused row (not on its buttons). ↑ / ↓ move to the previous / next expense. */
  protected rowKey(event: KeyboardEvent, e: Expense): void {
    const row = event.target as HTMLElement;
    // Esc closes the panel from anywhere in the row (a cell being edited handles its own Esc first).
    if (event.key === 'Escape' && this.selectedId() && !event.defaultPrevented) {
      event.preventDefault();
      return this.closePanel.emit();
    }
    if (row.tagName !== 'TR') return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.open.emit(e);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const list = this.expenses();
      const next = list[list.indexOf(e) + (event.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      this.focusRow(next.id);
      if (this.selectedId()) this.open.emit(next); // the panel follows
    } else if (event.key === 'Escape' && this.selectedId()) {
      event.preventDefault();
      this.closePanel.emit();
    }
  }

  /** Focus an expense's row (after ↑ / ↓, or when the panel closes — R57 AC3). */
  focusRow(id: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`tr[data-expense-id="${CSS.escape(id)}"]`)?.focus();
  }

  private clickTimer?: ReturnType<typeof setTimeout>;

  /**
   * R57 + R59: a click opens the panel — but inside an editable value it waits a moment, so a double-click
   * (= edit) doesn't open the panel first. Clicks inside a cell being edited never open it.
   */
  protected rowClick(event: MouseEvent, e: Expense): void {
    const target = event.target as HTMLElement;
    if (target.closest('app-editable-cell.editing')) return;
    clearTimeout(this.clickTimer);
    if (!target.closest('app-editable-cell.editable')) return this.open.emit(e);
    if (event.detail > 1) return; // the second click of a double-click: editing starts instead
    this.clickTimer = setTimeout(() => this.open.emit(e), 250);
  }

  /** The row's buttons do their own thing — not also open the panel. */
  protected act(event: Event, emit: () => void): void {
    event.stopPropagation();
    emit();
  }

  protected rowLabel(e: Expense): string {
    return [e.merchant || e.category?.name || 'Expense', e.category?.name, e.date].filter(Boolean).join(', ');
  }

  protected readonly isDay = (_: number, row: TableRow): boolean => 'kind' in row && row.kind === 'day';
  protected readonly isExpense = (_: number, row: TableRow): boolean => !('kind' in row);
}
