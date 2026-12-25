import { HttpErrorResponse } from '@angular/common/http';
import { formatCurrency } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, ValidationErrors } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Observable, catchError, debounceTime, map, of, startWith } from 'rxjs';
import { errorMessage } from '../../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { ExpenseEventsService } from '../../../../core/services/expense-events.service';
import { ExpenseService } from '../../../../core/services/expense.service';
import { GroupService } from '../../../../core/services/group.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { PAYMENT_METHODS } from '../../../../shared/constants';
import { BatchDuplicate, BatchRowError, Category, MissingSalary, PaymentMethod } from '../../../../shared/models';
import { addDaysIso, fromIsoDate, todayIso } from '../../../../shared/utils/date.utils';
import { prefersReducedMotion } from '../../../../shared/utils/motion';
import { ExpenseField, expenseErrorMessage, readAmount } from '../../../../shared/utils/expense-validators';
import { AddSeveralDraftService } from '../add-several-draft.service';
import {
  COLUMNS,
  Column,
  MAX_ROWS,
  RowGroup,
  RowValue,
  START_ROWS,
  isEmptyRow,
  rowGroup,
  toInput,
} from '../add-several-rows';
import { BatchDuplicatesDialog, DuplicateLine } from '../batch-duplicates-dialog/batch-duplicates-dialog';
import { BatchSalaryDialog } from '../batch-salary-dialog/batch-salary-dialog';
import { PASTE_COLUMNS, isMultiCell, readCell, splitClipboard } from '../paste-rows';
import { RepeatDialog } from '../repeat-dialog/repeat-dialog';
import { BatchSummaryDialog } from '../batch-summary-dialog/batch-summary-dialog';
import { LeaveCheck } from '../unsaved-rows.guard';

/**
 * An error from outside the validators (a pasted cell that couldn't be read, the server's answer) that lasts until the
 * value changes. `setErrors()` alone doesn't: the detail panel (T208) re-attaches a row's controls when it shows
 * that row again, which re-validates them and would drop the message.
 */
function stickyError(control: AbstractControl, key: 'paste' | 'server', message: string): void {
  const value = control.value;
  const check = (c: AbstractControl): ValidationErrors | null => (c.value === value ? { [key]: message } : null);
  control.addValidators(check);
  control.updateValueAndValidity();
}

/** What the server's batch call can say, beyond 201. */
interface SaveOptions {
  allowDuplicates?: boolean;
  /** Request indexes to leave out (Skip these). */
  skip?: number[];
}

/**
 * Add several (v14.2, R55, design §25.8) — many expenses over several days in one go. One FormArray of rows, shown
 * as a spreadsheet-like grid from 960px (Tab / Enter / Ctrl+D / paste) and as one card per row below. Save all asks
 * the server once; it checks everything before saving anything (salary first, duplicates), all or nothing.
 * The rows stay on this device until saved or discarded (draft), and leaving with rows asks first.
 */
@Component({
  selector: 'app-add-several-page',
  standalone: false,
  templateUrl: './add-several-page.html',
  styleUrl: './add-several-page.scss',
})
export class AddSeveralPage implements LeaveCheck {
  private readonly expenseService = inject(ExpenseService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly draft = inject(AddSeveralDraftService);
  private readonly events = inject(ExpenseEventsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly layout = inject(LayoutService);
  protected readonly group = inject(GroupService);

  private readonly auth = inject(AuthService);
  private readonly me = this.auth.userMe()?.user.id ?? '';
  protected readonly today = todayIso();
  protected readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] as Category[] });
  protected readonly recentIds = signal<string[]>([]);
  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly maxRows = MAX_ROWS;
  /** My last payment method (R33 AC2) — new rows start with it. */
  private lastPayment: PaymentMethod | null = null;

  protected readonly rows = new FormArray<RowGroup>([]);
  /** Bumps on every change of the rows (signals for the footer and the template). */
  private readonly version = toSignal(this.rows.valueChanges.pipe(map(() => Date.now()), startWith(0)), { initialValue: 0 });

  /** Rows with something in them — the ones that will be saved (R55 AC5: empty rows are ignored). */
  protected readonly filled = computed(() => {
    this.version();
    return this.rows.controls.filter((r) => !isEmptyRow(r.getRawValue()));
  });
  /** "12 expenses · 5 days · ₹4,560" (R55 AC5) — what's typed, never hidden by privacy mode (R48 AC2). */
  protected readonly summary = computed(() => {
    const rows = this.filled().map((r) => r.getRawValue());
    const n = rows.length;
    const days = new Set(rows.map((r) => r.date).filter(Boolean)).size;
    const total = rows.reduce((sum, r) => {
      const a = readAmount(r.amount);
      return a !== null && !Number.isNaN(a) ? sum + a : sum;
    }, 0);
    return `${n} ${n === 1 ? 'expense' : 'expenses'} · ${days} ${days === 1 ? 'day' : 'days'} · ${this.money(total)}`;
  });
  /** The phone's "Save all (₹2,100)". */
  protected readonly totalText = computed(() =>
    this.money(
      this.filled().reduce((sum, r) => {
        const a = readAmount(r.getRawValue().amount);
        return a !== null && !Number.isNaN(a) ? sum + a : sum;
      }, 0),
    ),
  );
  /** Every filled row right — Save all sends only then; otherwise it marks the wrong cells (R55 AC5). */
  protected readonly canSave = computed(() => this.filled().length > 0 && this.filled().every((r) => r.valid));
  protected readonly saving = signal(false);
  /** Set by Save all: from then on, wrong cells show their message even if never touched. */
  protected readonly tried = signal(false);
  /** Saved (or discarded) — leaving doesn't ask any more. */
  private done = false;

  /** Laptop / tablet (T208): the row shown in the detail panel (null = panel closed). */
  protected readonly selected = signal<number | null>(0);
  /** Phone (T207): the card in view, and the scrolling deck that holds them. */
  protected readonly current = signal(0);
  private readonly deck = viewChild<ElementRef<HTMLElement>>('deck');

  constructor() {
    const saved = this.me ? this.draft.load(this.me) : null;
    if (saved) {
      saved.slice(0, MAX_ROWS).forEach((v) => this.rows.push(rowGroup({ ...this.blank(), ...v })));
      const n = this.rows.controls.filter((r) => !isEmptyRow(r.getRawValue())).length; // the empty rows don't count
      this.notification.success(n === 1 ? 'Your unsaved row is back' : `Your ${n} unsaved rows are back`);
    } else {
      // The phone shows one card at a time — one empty card is enough to start.
      for (let i = 0; i < START_ROWS; i++) this.rows.push(rowGroup(this.blank()));
    }
    // R55 AC8: keep the rows on this device (half a second after typing stops); nothing typed → no draft.
    this.rows.valueChanges.pipe(debounceTime(500), takeUntilDestroyed()).subscribe(() => this.keepDraft());

    this.expenseService
      .hints()
      .pipe(catchError(() => of(null)), takeUntilDestroyed())
      .subscribe((h) => {
        this.recentIds.set(h?.recentCategoryIds ?? []);
        this.lastPayment = h?.paymentMethod ?? null;
        // Rows nobody has touched yet get my last payment method too.
        for (const r of this.rows.controls) {
          const pm = r.controls.paymentMethod;
          if (!pm.value && pm.pristine && isEmptyRow(r.getRawValue())) pm.setValue(this.lastPayment, { emitEvent: false });
        }
      });
  }

  // ---- Rows ------------------------------------------------------------------------------------------------------

  /** A new row: the date of the row above (or today), Paid by me, my last payment method (R55 AC2). */
  private blank(date = this.today): RowValue {
    return { date, amount: '', categoryId: '', merchant: '', note: '', paymentMethod: this.lastPayment, userId: this.me };
  }

  protected addRow(focus = true): RowGroup | null {
    if (this.rows.length >= MAX_ROWS) {
      this.notification.error(`${MAX_ROWS} rows at most — save these first`);
      return null;
    }
    const last = this.rows.at(this.rows.length - 1)?.getRawValue();
    const row = rowGroup(this.blank(last?.date || this.today));
    this.rows.push(row);
    if (focus) this.focusCell(this.rows.length - 1, 'amount');
    return row;
  }

  protected duplicate(i: number): void {
    if (this.rows.length >= MAX_ROWS) return void this.notification.error(`${MAX_ROWS} rows at most`);
    this.rows.insert(i + 1, rowGroup(this.rows.at(i).getRawValue()));
    if (this.layout.isPhone()) this.goTo(i + 1);
    this.focusCell(i + 1, 'amount');
  }

  protected remove(i: number): void {
    if (this.rows.length === 1) {
      this.rows.at(0).reset(this.blank()); // the page always keeps one row to type in
      return;
    }
    this.rows.removeAt(i);
    if (this.layout.isPhone()) this.goTo(Math.min(i, this.rows.length - 1));
    else if (this.selected() !== null) this.selected.set(Math.min(this.selected()!, this.rows.length - 1));
    this.focusCell(Math.min(i, this.rows.length - 1), 'amount');
  }

  /** R55 AC3: Repeat… → one row per day; the row itself becomes the first day, the copies follow it. */
  protected repeat(i: number): void {
    const v = this.rows.at(i).getRawValue();
    const what = [v.merchant.trim() || this.categoryName(v.categoryId), v.amount ? `₹${v.amount}` : ''].filter(Boolean).join(' ');
    RepeatDialog.open(this.dialog, { from: v.date || this.today, room: MAX_ROWS - this.rows.length, what: what || 'this row' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((dates) => {
        if (!dates?.length) return;
        this.rows.at(i).controls.date.setValue(dates[0]);
        dates.slice(1).forEach((date, k) => this.rows.insert(i + 1 + k, rowGroup({ ...v, date })));
        this.notification.success(`${dates.length} rows for ${v.merchant.trim() || 'this expense'}`);
      });
  }

  protected categoryName(id: string): string {
    return this.categories().find((c) => c.id === id)?.name ?? '';
  }

  protected dayLabel(iso: string): string {
    if (!iso) return 'Pick a date';
    if (iso === this.today) return 'Today';
    if (iso === addDaysIso(this.today, -1)) return 'Yesterday';
    return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(fromIsoDate(iso));
  }

  // ---- Laptop / tablet: rows + detail panel (T208) -------------------------------------------------------------

  protected select(i: number): void {
    this.selected.set(Math.max(0, Math.min(i, this.rows.length - 1)));
  }

  protected closeDetail(): void {
    const i = this.selected();
    this.selected.set(null);
    if (i !== null) this.focusRow(i);
  }

  /** On a row: ↑ / ↓ move (and show) the selection; Enter → the panel's amount; Delete removes nothing (menu). */
  protected rowKey(event: KeyboardEvent, i: number): void {
    if (event.target !== event.currentTarget) return; // keys inside the row's ⋯ menu button
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(0, Math.min(i + (event.key === 'ArrowDown' ? 1 : -1), this.rows.length - 1));
      this.select(next);
      this.focusRow(next);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.focusCell(i, 'amount');
    }
  }

  private focusRow(i: number): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`tr[data-row="${i}"]`)?.focus(), {
      injector: this.injector,
    });
  }

  protected categoryOf(id: string): Category | undefined {
    return this.categories().find((c) => c.id === id);
  }

  /** "10 Dec" in the row's date pill. */
  protected shortDay(iso: string): string {
    return iso ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(fromIsoDate(iso)) : '—';
  }

  protected amountLabel(text: string): string {
    const a = readAmount(text);
    return a !== null && !Number.isNaN(a) && text.trim() ? this.money(a) : '—';
  }

  /** What a screen reader hears on a row: "Row 2: Shell Petrol, Fuel, ₹1,200, 10 Dec, needs a fix". */
  protected rowLabel(row: RowGroup, i: number): string {
    const v = row.getRawValue();
    const state = this.stepState(row);
    const parts = [v.merchant.trim() || 'no shop', this.categoryName(v.categoryId) || 'no category', this.amountLabel(v.amount), this.shortDay(v.date)];
    if (state === 'wrong') parts.push('needs a fix');
    return `Row ${i + 1}: ${parts.join(', ')}`;
  }

  // ---- Phone: a deck of cards (T207) ---------------------------------------------------------------------------

  private money(total: number): string {
    return formatCurrency(total, 'en-IN', '₹', 'INR', Number.isInteger(total) ? '1.0-0' : '1.2-2');
  }

  /** The step's mark: ✓ ready, ! needs a fix (after Save all or once typed in), nothing while empty. */
  protected stepState(row: RowGroup): 'done' | 'wrong' | 'empty' {
    this.version();
    if (isEmptyRow(row.getRawValue())) return 'empty';
    if (row.valid) return 'done';
    return this.tried() || row.touched ? 'wrong' : 'empty';
  }

  /** Show card i (the numbers, Previous, a new card, a wrong one after Save all). */
  protected goTo(i: number): void {
    const index = Math.max(0, Math.min(i, this.rows.length - 1));
    this.current.set(index);
    afterNextRender(
      () =>
        this.deck()
          ?.nativeElement.children.item(index)
          ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', inline: 'center', block: 'nearest' }),
      { injector: this.injector },
    );
  }

  /** Swiping (scroll-snap) → the card nearest the middle is the current one. */
  protected onDeckScroll(): void {
    const deck = this.deck()?.nativeElement;
    if (!deck) return;
    const middle = deck.scrollLeft + deck.clientWidth / 2;
    let best = 0;
    let gap = Infinity;
    Array.from(deck.children).forEach((el, i) => {
      const card = el as HTMLElement;
      const d = Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
      if (d < gap) {
        gap = d;
        best = i;
      }
    });
    if (best !== this.current()) this.current.set(best);
  }

  /** + New / New card: a card after the last (date of the one before), shown and ready to type the amount. */
  protected newCard(): void {
    if (!this.addRow(false)) return;
    const last = this.rows.length - 1;
    this.goTo(last);
    this.focusCell(last, 'amount');
  }

  // ---- Messages ---------------------------------------------------------------------------------------------------

  /** A cell's message: only for a row with something in it, once touched or after Save all was tried. */
  protected message(row: RowGroup, field: Column): string {
    this.version();
    const control = row.controls[field];
    if (!control.errors || isEmptyRow(row.getRawValue())) return '';
    if (!control.touched && !this.tried()) return '';
    return expenseErrorMessage(field as ExpenseField, control.errors);
  }

  // ---- Keyboard + paste (grid, R55 AC2 / AC4) --------------------------------------------------------------------

  private cellOf(target: EventTarget | null): { row: number; col: Column } | null {
    const tr = (target as HTMLElement | null)?.closest<HTMLElement>('tr[data-row]');
    if (tr) return { row: Number(tr.dataset['row']), col: 'date' }; // pasting on a row (T208) starts at its Date
    const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-cell]');
    if (!el) return null;
    const [row, col] = (el.dataset['cell'] ?? '').split(':');
    return COLUMNS.includes(col as Column) ? { row: Number(row), col: col as Column } : null;
  }

  /** Enter → the same column one row down (a new row at the end); Ctrl+D → copy the cell above. */
  protected gridKey(event: KeyboardEvent): void {
    const cell = this.cellOf(event.target);
    if (!cell) return;
    const tag = (event.target as HTMLElement).tagName;
    if (event.key === 'Enter' && !event.shiftKey && tag !== 'BUTTON' && tag !== 'TEXTAREA') {
      event.preventDefault();
      if (cell.row === this.rows.length - 1 && !this.addRow(false)) return;
      this.focusCell(cell.row + 1, cell.col);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault(); // not the browser's bookmark
      if (cell.row === 0) return;
      const above = this.rows.at(cell.row - 1).controls[cell.col].value;
      const control = this.rows.at(cell.row).controls[cell.col] as { setValue(v: unknown): void; markAsDirty(): void };
      control.setValue(above);
      control.markAsDirty();
    }
  }

  /**
   * R55 AC4: rows copied from a spreadsheet fill the grid from the cell pasted into — Date, Amount, Category,
   * Merchant, Note, Payment. Names match ignoring case; a cell that can't be read keeps its reason (no guessing).
   */
  protected gridPaste(event: ClipboardEvent): void {
    const cell = this.cellOf(event.target);
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!cell || !isMultiCell(text)) return; // one value: the browser pastes it as usual
    event.preventDefault();
    const start = Math.max(PASTE_COLUMNS.indexOf(cell.col as (typeof PASTE_COLUMNS)[number]), 0);
    const lines = splitClipboard(text);
    let used = 0;
    let unreadable = 0;
    for (const [k, cells] of lines.entries()) {
      const r = cell.row + k;
      if (r >= MAX_ROWS) break;
      if (r >= this.rows.length) this.addRow(false);
      const row = this.rows.at(r);
      used++;
      cells.forEach((raw, j) => {
        const col = PASTE_COLUMNS[start + j];
        if (!col) return;
        const read = readCell(col, raw, this.categories(), this.today);
        const control = row.controls[col] as AbstractControl;
        if ('error' in read) {
          unreadable++;
          if (col === 'categoryId' || col === 'paymentMethod') control.setValue(col === 'categoryId' ? '' : null);
          stickyError(control, 'paste', read.error);
        } else {
          control.setValue(col === 'amount' && read.value !== null ? String(read.value) : (read.value ?? (col === 'paymentMethod' ? null : '')));
        }
        control.markAsTouched();
        control.markAsDirty();
      });
    }
    const dropped = lines.length - used;
    const parts = [`Pasted ${used} ${used === 1 ? 'row' : 'rows'}`];
    if (unreadable) parts.push(`${unreadable} ${unreadable === 1 ? 'cell needs' : 'cells need'} a look`);
    if (dropped) parts.push(`${dropped} left out (${MAX_ROWS} rows at most)`);
    this.notification.success(parts.join(' · '));
  }

  /** Puts the focus in a cell once it's on screen (new rows render on the next pass). */
  private focusCell(row: number, col: Column): void {
    if (!this.layout.isPhone()) this.select(row); // the panel shows that row's fields
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`[data-cell="${row}:${col}"] input, [data-cell="${row}:${col}"] select, [data-cell="${row}:${col}"] button, input[data-cell="${row}:${col}"], select[data-cell="${row}:${col}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  // ---- Save all (R55 AC6–AC7) ------------------------------------------------------------------------------------

  /**
   * Save all. On the phone (T207) a valid batch is shown first — every expense and the total — and saved only after
   * "Save N expenses"; the laptop grid already shows everything at once.
   */
  protected saveAll(): void {
    if (!this.layout.isPhone() || !this.canSave() || this.saving()) return this.submit();
    BatchSummaryDialog.open(this.dialog, {
      lines: this.filled().map((r) => {
        const v = r.getRawValue();
        return {
          n: this.rows.controls.indexOf(r) + 1,
          shop: v.merchant.trim(),
          category: this.categoryName(v.categoryId),
          day: this.dayLabel(v.date),
          paidBy: this.group.members().find((m) => m.id === v.userId)?.name ?? '',
          payment: this.paymentMethods.find((p) => p.value === v.paymentMethod)?.label ?? '',
          amount: this.money(readAmount(v.amount) ?? 0),
        };
      }),
      counts: this.summary().split(' · ').slice(0, 2).join(' · '),
      total: this.totalText(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => ok && this.submit());
  }

  private submit(options: SaveOptions = {}): void {
    this.tried.set(true);
    if (this.saving()) return;
    if (!this.canSave()) {
      // Nothing is sent: every wrong cell shows its message, and the focus goes to the first one.
      this.filled().forEach((r) => r.markAllAsTouched());
      const row = this.filled().find((r) => r.invalid);
      const col = row && COLUMNS.find((c) => row.controls[c].invalid);
      if (row && col) {
        if (this.layout.isPhone()) this.goTo(this.rows.controls.indexOf(row)); // T207: show that card
        this.focusCell(this.rows.controls.indexOf(row), col);
      }
      if (this.filled().length) this.notification.error('Fix the marked rows first');
      return;
    }
    const entries = this.filled();
    const rows = entries.map((r) => toInput(r.getRawValue()));
    this.saving.set(true);
    this.expenseService
      .createBatch({ rows, ...options })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          this.finish(result.ids.length, result.batchId);
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.handleError(err, entries, options);
        },
      });
  }

  private handleError(err: HttpErrorResponse, entries: RowGroup[], options: SaveOptions): void {
    if (err.status === 400 && Array.isArray(err.error?.errors)) {
      for (const e of err.error.errors as BatchRowError[]) {
        const control = entries[e.index]?.get(e.field);
        if (control) {
          stickyError(control, 'server', e.message);
          control.markAsTouched();
        }
      }
      this.notification.error('Some rows need fixing — see the marked cells');
      return;
    }
    if (err.status === 409 && err.error?.code === 'SALARY_REQUIRED') {
      BatchSalaryDialog.open(this.dialog, { missing: err.error.missing as MissingSalary[], me: this.me })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((ok) => ok && this.submit(options));
      return;
    }
    if (err.status === 409 && err.error?.code === 'POSSIBLE_DUPLICATES') {
      const duplicates = err.error.rows as BatchDuplicate[];
      const lines: DuplicateLine[] = duplicates.map((d) => {
        const row = entries[d.index];
        const v = row.getRawValue();
        const sameAs = d.match.row !== undefined ? this.rows.controls.indexOf(entries[d.match.row]) + 1 : undefined;
        return {
          rowNumber: this.rows.controls.indexOf(row) + 1,
          summary: [`₹${v.amount}`, v.merchant.trim() || this.categoryName(v.categoryId), this.dayLabel(v.date)].join(' · '),
          duplicate: d,
          sameAsRow: sameAs,
        };
      });
      BatchDuplicatesDialog.open(this.dialog, lines)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((choice) => {
          if (choice === 'all') this.submit({ ...options, allowDuplicates: true });
          else if (choice === 'skip') this.submit({ ...options, skip: [...(options.skip ?? []), ...duplicates.map((d) => d.index)] });
        });
      return;
    }
    this.notification.error(errorMessage(err)); // 429, 500 ("Nothing was saved"), offline — the rows stay
  }

  /** R55 AC7: back to Expenses with "12 expenses added · Undo"; Undo removes them all. */
  private finish(count: number, batchId: string | null): void {
    this.done = true;
    if (this.me) this.draft.clear(this.me);
    this.router.navigate(['/expenses']);
    if (!count || !batchId) {
      this.notification.success('Nothing added — every row was skipped');
      return;
    }
    // Not tied to this page: the snackbar outlives it (we're on Expenses by then).
    this.notification.undo(`${count} ${count === 1 ? 'expense' : 'expenses'} added`, 'Undo', 8000).subscribe(() => {
      this.expenseService.undoBatch(batchId).subscribe({
        next: (r) => {
          this.events.notifyChanged();
          this.notification.success(`${r.removed} ${r.removed === 1 ? 'expense' : 'expenses'} removed`);
        },
      });
    });
  }

  // ---- Draft + leaving (R55 AC8) ---------------------------------------------------------------------------------

  private keepDraft(): void {
    if (!this.me || this.done) return;
    const values = this.rows.getRawValue();
    if (values.some((v) => !isEmptyRow(v))) this.draft.save(this.me, values);
    else this.draft.clear(this.me);
  }

  protected discard(): void {
    const n = this.filled().length;
    if (!n) return;
    ConfirmDialog.open(this.dialog, {
      title: `Discard ${n} ${n === 1 ? 'row' : 'rows'}?`,
      message: 'They are removed from this device. Nothing has been saved yet.',
      confirmText: 'Discard',
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (!ok) return;
        if (this.me) this.draft.clear(this.me);
        this.rows.clear();
        for (let i = 0; i < START_ROWS; i++) this.rows.push(rowGroup(this.blank()));
        this.current.set(0);
        this.selected.set(0);
        this.tried.set(false);
      });
  }

  canLeave(): boolean | Observable<boolean> {
    if (this.saving()) {
      this.notification.error('Still saving. One moment, please.'); // v19.2 (R100 AC3)
      return false;
    }
    const n = this.filled().length;
    if (this.done || !n || !this.auth.userMe()) return true; // signed out: Sign out asked already (R106 AC4)
    return ConfirmDialog.open(this.dialog, {
      title: `Discard ${n} ${n === 1 ? 'row' : 'rows'}?`,
      message: 'You are leaving Add several without saving.',
      confirmText: 'Discard',
      cancelText: 'Stay',
    }).pipe(
      map((ok) => {
        if (ok) {
          this.done = true;
          if (this.me) this.draft.clear(this.me);
        }
        return ok;
      }),
    );
  }
}
