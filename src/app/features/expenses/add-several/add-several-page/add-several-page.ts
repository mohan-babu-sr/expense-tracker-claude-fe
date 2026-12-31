import { HttpErrorResponse } from '@angular/common/http';
import { Location, formatCurrency } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, ValidationErrors } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, catchError, debounceTime, map, of } from 'rxjs';
import { errorMessage } from '../../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../../core/services/auth.service';
import { CardService } from '../../../../core/services/card.service';
import { CategoryService } from '../../../../core/services/category.service';
import { ExpenseEventsService } from '../../../../core/services/expense-events.service';
import { ExpenseService } from '../../../../core/services/expense.service';
import { GroupService } from '../../../../core/services/group.service';
import { LayoutService } from '../../../../core/services/layout.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { tickTime } from '../../../../shared/components/form/form-popup';
import { BatchDuplicate, BatchRowError, Category, MissingSalary, PaymentMethod } from '../../../../shared/models';
import { dayLabel, todayIso } from '../../../../shared/utils/date.utils';
import { ExpenseField, amountOf, expenseErrorMessage } from '../../../../shared/utils/expense-validators';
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
 * Add several (v14.2, R55, design §25.8; v24.0, R119 AC11, design §78.7): many expenses over several days in one go. One FormArray of
 * rows, shown as a list; one of them is open: over the whole screen on the phone, inside the list on a tablet, beside it from 1100 px.
 * Save all asks the server once; it checks everything before saving anything (salary first, duplicates), all or nothing.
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
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly group = inject(GroupService);
  protected readonly phone = inject(LayoutService).isPhone;
  /** Room for the open expense beside the list. */
  protected readonly beside = toSignal(inject(BreakpointObserver).observe('(min-width: 1100px)').pipe(map((s) => s.matches)), { initialValue: false });

  private readonly auth = inject(AuthService);
  private readonly me = this.auth.userMe()?.user.id ?? '';
  private readonly today = todayIso();
  private readonly recentIds = signal<string[]>([]);
  private readonly categories = toSignal(inject(CategoryService).getChoices(), { initialValue: [] as Category[] });
  protected readonly maxRows = MAX_ROWS;
  protected readonly known = computed(() => ({ all: this.categories(), recent: this.recentIds() }));
  /** My last payment method (R33 AC2) — new rows start with it. */
  private lastPayment: PaymentMethod | null = null;
  private lastCard: string | null = null;

  protected readonly rows = new FormArray<RowGroup>([]);
  /** Counts every change of the rows (signals for the list and the footer). */
  private readonly version = signal(0);

  /** Rows with something in them — the ones that will be saved (R55 AC5: empty rows are ignored). */
  protected readonly filled = computed(() => {
    this.version();
    return this.rows.controls.filter((r) => !isEmptyRow(r.getRawValue()));
  });
  protected readonly countText = computed(() => {
    const n = this.filled().length;
    return `${n} ${n === 1 ? 'expense' : 'expenses'}`;
  });
  /** What's typed, never hidden by privacy mode (R48 AC2). */
  protected readonly totalText = computed(() => this.money(this.filled().reduce((sum, r) => sum + (amountOf(r.controls.amount.value) ?? 0), 0)));
  protected readonly saveText = computed(() => (this.filled().length > 1 ? `Save all ${this.filled().length}` : 'Save'));
  /** Every filled row right: Save all sends only then; otherwise it opens the first wrong one (R55 AC5). */
  private readonly canSave = computed(() => this.filled().length > 0 && this.filled().every((r) => r.valid));
  protected readonly saving = signal(false);
  /** Saved: the button is a tick for a moment. */
  protected readonly saved = signal(false);
  /** Set by Save all: from then on, wrong fields show their message even if never touched. */
  private readonly tried = signal(false);
  /** Saved (or discarded) — leaving doesn't ask any more. */
  private done = false;

  /** Tablet, laptop: the open row; null = only the list. */
  private readonly picked = signal<number | null>(0);
  /** Phone: the open row is in the address (?row=2), so Back goes to the list first. */
  private readonly inAddress = toSignal(this.route.queryParamMap.pipe(map((q) => Number(q.get('row')) || 0)), { initialValue: 0 });
  private cameFromList = false;
  protected readonly selected = computed(() => {
    this.version();
    const i = this.phone() ? this.inAddress() - 1 : this.picked();
    return i !== null && i >= 0 && i < this.rows.length ? i : null;
  });
  /** A field to type in as soon as its row is open. */
  private readonly wanted = signal<{ row: number; col: Column } | null>(null);

  /** What the list shows of each row. */
  protected readonly list = computed(() => {
    this.version();
    return this.rows.controls.map((row) => {
      const v = row.getRawValue();
      const category = this.categories().find((c) => c.id === v.categoryId);
      const wrong = COLUMNS.map((c) => this.message(row, c)).find((m) => m) ?? '';
      const payer = v.userId === this.me ? 'You' : (this.group.members().find((m) => m.id === v.userId)?.name ?? '');
      const amount = amountOf(v.amount);
      return {
        row,
        wrong,
        shop: v.merchant.trim(),
        icon: category?.icon ?? 'category',
        color: category?.color ?? null,
        about: [category?.name, v.date ? dayLabel(v.date).split(',')[0] : '', payer].filter(Boolean).join(' · '),
        amount: amount === null ? '–' : this.money(amount),
      };
    });
  });

  constructor() {
    inject(CardService).loadChoices();
    this.rows.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.changed());
    const saved = this.me ? this.draft.load(this.me) : null;
    if (saved) {
      saved.slice(0, MAX_ROWS).forEach((v) => this.rows.push(rowGroup({ ...this.blank(), ...v })));
      const n = this.rows.controls.filter((r) => !isEmptyRow(r.getRawValue())).length; // the empty rows don't count
      this.notification.success(n === 1 ? 'Your unsaved row is back' : `Your ${n} unsaved rows are back`);
    } else {
      for (let i = 0; i < START_ROWS; i++) this.rows.push(rowGroup(this.blank()));
      if (this.phone()) this.whenDrawn(() => this.focusField(0, 'amount')); // straight into the first one
    }
    // R55 AC8: keep the rows on this device (half a second after typing stops); nothing typed → no draft.
    this.rows.valueChanges.pipe(debounceTime(500), takeUntilDestroyed()).subscribe(() => this.keepDraft());

    this.expenseService
      .hints()
      .pipe(catchError(() => of(null)), takeUntilDestroyed())
      .subscribe((h) => {
        this.recentIds.set(h?.recentCategoryIds ?? []);
        this.lastPayment = h?.paymentMethod ?? null;
        this.lastCard = (this.lastPayment === 'Card' && h?.cardId) || null;
        // Rows nobody has touched yet get my last payment method too.
        for (const r of this.rows.controls) {
          const pm = r.controls.paymentMethod;
          if (!pm.value && pm.pristine && isEmptyRow(r.getRawValue())) {
            pm.setValue(this.lastPayment);
            r.controls.cardId.setValue(this.lastCard);
          }
        }
      });
    let before: number | null = null;
    effect(() => {
      const open = this.selected();
      const wanted = this.wanted();
      untracked(() => {
        if (wanted && wanted.row === open) {
          this.wanted.set(null);
          this.whenDrawn(() => this.field(wanted.row, wanted.col)?.focus());
        } else if (this.phone() && open !== before) this.whenDrawn(() => this.find(open === null ? `[data-row="${before}"]` : 'app-one-expense section')?.focus());
        if (open !== before && before !== null) this.leaveRow(before);
        if (open === null) this.cameFromList = false;
        before = open;
      });
    });
  }

  // ---- Rows ------------------------------------------------------------------------------------------------------

  /** A new row: the date of the row above (or today), Paid by me, my last payment method (R55 AC2). */
  private blank(date = this.today): RowValue {
    return { date, amount: '', categoryId: '', merchant: '', note: '', paymentMethod: this.lastPayment, cardId: this.lastCard, userId: this.me, labelIds: [] };
  }

  protected addRow(focus = true): RowGroup | null {
    if (this.rows.length >= MAX_ROWS) {
      this.notification.error(`${MAX_ROWS} rows at most. Save these first.`);
      return null;
    }
    const last = this.rows.at(this.rows.length - 1)?.getRawValue();
    const row = rowGroup(this.blank(last?.date || this.today));
    this.rows.push(row);
    if (focus) this.focusField(this.rows.length - 1, 'amount');
    return row;
  }

  protected duplicate(i: number): void {
    if (this.rows.length >= MAX_ROWS) return void this.notification.error(`${MAX_ROWS} rows at most`);
    this.rows.insert(i + 1, rowGroup(this.rows.at(i).getRawValue()));
    this.focusField(i + 1, 'amount');
  }

  protected remove(i: number): void {
    if (this.rows.length === 1) this.rows.at(0).reset(this.blank()); // the page always keeps one row to type in
    else this.rows.removeAt(i);
    this.open(this.phone() ? null : Math.min(i, this.rows.length - 1));
  }

  /** R55 AC3: Repeat… → one row per day; the row itself becomes the first day, the copies follow it. */
  protected repeat(i: number): void {
    const v = this.rows.at(i).getRawValue();
    const what = [v.merchant.trim() || this.categoryName(v.categoryId), this.amountLabel(v)].filter(Boolean).join(' ');
    RepeatDialog.open(this.dialog, { from: v.date || this.today, room: MAX_ROWS - this.rows.length, what: what || 'this row' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((dates) => {
        if (!dates?.length) return;
        this.rows.at(i).controls.date.setValue(dates[0]);
        dates.slice(1).forEach((date, k) => this.rows.insert(i + 1 + k, rowGroup({ ...v, date })));
        this.open(null);
        this.notification.success(`${dates.length} rows for ${v.merchant.trim() || 'this expense'}`);
      });
  }

  private categoryName(id: string): string {
    return this.categories().find((c) => c.id === id)?.name ?? '';
  }

  private amountLabel(v: RowValue): string {
    const a = amountOf(v.amount);
    return a === null ? '' : this.money(a);
  }

  private money(total: number): string {
    return formatCurrency(total, 'en-IN', '₹', 'INR', Number.isInteger(total) ? '1.0-0' : '1.2-2');
  }

  private changed(): void {
    this.version.update((n) => n + 1);
  }

  // ---- Which one is open -------------------------------------------------------------------------------------------

  /** Opens a row (null = only the list). */
  protected open(i: number | null): void {
    const now = this.selected();
    if (!this.phone()) return this.picked.set(i);
    if (i === null) {
      if (now === null) return;
      if (this.cameFromList) this.location.back();
      else void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    } else if (i !== now) {
      if (now === null) this.cameFromList = true;
      void this.router.navigate([], { relativeTo: this.route, queryParams: { row: i + 1 }, replaceUrl: now !== null });
    }
  }

  protected tap(i: number): void {
    if (this.selected() === i && !this.beside()) this.open(null);
    else this.open(i);
  }

  protected next(i: number): void {
    this.open(i + 1 < this.rows.length ? i + 1 : null);
    if (i + 1 >= this.rows.length && !this.phone()) this.whenDrawn(() => this.find(`[data-row="${i}"]`)?.focus());
  }

  protected closeRow(i: number): void {
    this.open(null);
    if (!this.phone()) this.whenDrawn(() => this.find(`[data-row="${i}"]`)?.focus());
  }

  /** Closed, also with the phone's Back: from now on the list says what it still needs. */
  private leaveRow(i: number): void {
    const row = this.rows.controls[i];
    if (!row) return;
    if (!isEmptyRow(row.getRawValue())) row.markAllAsTouched();
    else if (this.phone() && this.selected() === null && this.rows.length > 1) this.rows.removeAt(i); // added, then nothing typed
    this.changed();
  }

  /** ↑ ↓ change the row; Enter goes to its amount. */
  protected rowKey(event: KeyboardEvent, i: number): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(0, Math.min(i + (event.key === 'ArrowDown' ? 1 : -1), this.rows.length - 1));
      this.open(next);
      this.whenDrawn(() => this.find(`[data-row="${next}"]`)?.focus());
    } else if (event.key === 'Enter' && this.beside()) {
      event.preventDefault();
      this.focusField(i, 'amount');
    }
  }

  private whenDrawn(run: () => void): void {
    afterNextRender(run, { injector: this.injector });
  }

  private find(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  private field(row: number, col: Column): HTMLElement | null {
    return this.find(`[data-cell="${row}:${col}"] :is(input, button)`);
  }

  /** Opens the row and puts the focus in one of its fields. */
  private focusField(row: number, col: Column): void {
    this.wanted.set({ row, col });
    this.open(row);
  }

  // ---- Messages ---------------------------------------------------------------------------------------------------

  /** What is wrong with a field: only for a row with something in it, once it was left or after Save all. */
  protected readonly message = (row: RowGroup, field: Column): string => {
    this.version();
    const control = row.controls[field];
    if (!control.errors || isEmptyRow(row.getRawValue())) return '';
    if (!control.touched && !this.tried()) return '';
    return expenseErrorMessage(field as ExpenseField, control.errors);
  };

  // ---- Keyboard + paste (grid, R55 AC2 / AC4) --------------------------------------------------------------------

  private cellOf(target: EventTarget | null): { row: number; col: Column } | null {
    const line = (target as HTMLElement | null)?.closest<HTMLElement>('[data-row]');
    if (line) return { row: Number(line.dataset['row']), col: 'date' }; // pasting on a row starts at its Date
    const el = (target as HTMLElement | null)?.closest<HTMLElement>('[data-cell]');
    if (!el) return null;
    const [row, col] = (el.dataset['cell'] ?? '').split(':');
    return COLUMNS.includes(col as Column) ? { row: Number(row), col: col as Column } : null;
  }

  /** Enter → the same field of the next one (a new row at the end); Ctrl+D → copy it from above. */
  protected gridKey(event: KeyboardEvent): void {
    const cell = this.cellOf(event.target);
    if (!cell || this.phone()) return;
    const tag = (event.target as HTMLElement).tagName;
    if (event.key === 'Enter' && !event.shiftKey && tag !== 'BUTTON' && tag !== 'TEXTAREA') {
      event.preventDefault();
      if (cell.row === this.rows.length - 1 && !this.addRow(false)) return;
      this.focusField(cell.row + 1, cell.col);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
      event.preventDefault(); // not the browser's bookmark
      if (cell.row === 0) return;
      const above = this.rows.at(cell.row - 1).controls[cell.col].value;
      const control = this.rows.at(cell.row).controls[cell.col] as { setValue(v: unknown): void; markAsDirty(): void };
      control.setValue(above);
      control.markAsDirty();
      if (cell.col === 'paymentMethod') this.rows.at(cell.row).controls.cardId.setValue(this.rows.at(cell.row - 1).controls.cardId.value);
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
        if (col === 'paymentMethod') row.controls.cardId.setValue(null); // "card" in a paste = another card (R122 AC5)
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

  // ---- Save all (R55 AC6–AC7) ------------------------------------------------------------------------------------

  protected saveAll(): void {
    this.submit();
  }

  private submit(options: SaveOptions = {}): void {
    this.tried.set(true);
    if (this.saving()) return;
    if (!this.canSave()) {
      // Nothing is sent: every wrong row says why, and the first one opens at its first mistake.
      this.filled().forEach((r) => r.markAllAsTouched());
      this.changed();
      const row = this.filled().find((r) => r.invalid);
      const col = row && COLUMNS.find((c) => row.controls[c].invalid);
      if (row && col) {
        this.focusField(this.rows.controls.indexOf(row), col);
      }
      if (this.filled().length) this.notification.error('Fix the marked expenses first');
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
          this.done = true;
          if (this.me) this.draft.clear(this.me);
          this.saved.set(true);
          setTimeout(() => this.finish(result.ids.length, result.batchId), tickTime());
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
        const control = entries[e.index]?.get(e.field === 'cardId' ? 'paymentMethod' : e.field);
        if (control) {
          stickyError(control, 'server', e.message);
          control.markAsTouched();
        }
      }
      this.changed();
      this.notification.error('Some expenses need fixing. They are marked in the list.');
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
          summary: [this.amountLabel(v), v.merchant.trim() || this.categoryName(v.categoryId), v.date ? dayLabel(v.date) : ''].join(' · '),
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
    this.saving.set(false);
    void this.router.navigate(['/expenses']);
    if (!count || !batchId) {
      this.notification.success('Nothing added: every row was skipped');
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
        this.picked.set(0);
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
