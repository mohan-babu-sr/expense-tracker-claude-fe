import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { Expense } from '../../../shared/models';
import { addDaysIso, fromIsoDate, todayIso } from '../../../shared/utils/date.utils';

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

  readonly page = output<PageEvent>();
  readonly edit = output<Expense>();
  readonly delete = output<Expense>();
  /** R33 AC4. */
  readonly addAgain = output<Expense>();

  /** v11 (R41 AC2): what first (category + merchant), then who, how, how much. */
  protected readonly columns = ['description', 'user', 'paymentMethod', 'amount', 'actions'];
  /** Day header row: date over description…method, total under Amount, nothing under the actions (v13.4). */
  protected readonly dayColumns = ['dayLabel', 'dayTotal', 'dayEnd'];
  protected readonly pageSizeOptions = [10, 25, 50];
  /** R23: Edit/Delete only on the signed-in member's own expenses; others get a lock that opens them read-only. */
  protected readonly auth = inject(AuthService);
  /** R42 AC5 (v12): which rows are "not counted". */
  protected readonly group = inject(GroupService);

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

  protected readonly isDay = (_: number, row: TableRow): boolean => 'kind' in row && row.kind === 'day';
  protected readonly isExpense = (_: number, row: TableRow): boolean => !('kind' in row);
}
