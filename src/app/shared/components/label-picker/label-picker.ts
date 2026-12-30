import { HttpErrorResponse } from '@angular/common/http';
import { Component, booleanAttribute, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { LabelService } from '../../../core/services/label.service';
import { newRequestId } from '../../utils/request-id';
import { tripDates, tripPhase } from '../../utils/trips';

export interface LabelPickerData {
  /** On the expense, or on all selected ones. */
  all: string[];
  /** Select many: on some of the selected ones. */
  some?: string[];
}

export interface LabelPickerResult {
  /** Ticked. */
  on: string[];
  /** Left as they were, on some of the expenses. */
  some: string[];
}

const LABELS_PER_EXPENSE = 5;

/** Tick labels, or make a new one by typing its name (v22.0, R114 AC3, AC7). Nothing is put on an expense here: Done hands the choice back. */
@Component({
  selector: 'app-label-picker',
  standalone: false,
  templateUrl: './label-picker.html',
  styleUrl: './label-picker.scss',
  host: { '[class.label-picker--embedded]': 'embedded()' },
})
export class LabelPicker {
  /** v23.0 (R115 AC7): inside the expense form, without a window around it: every tick counts at once (`changed`). */
  readonly embedded = input(false, { transform: booleanAttribute });
  readonly ids = input<string[]>([]);
  readonly changed = output<string[]>();

  private readonly service = inject(LabelService);
  private readonly dialogRef = inject<MatDialogRef<LabelPicker, LabelPickerResult>>(MatDialogRef, { optional: true });
  private readonly sheetRef = inject<MatBottomSheetRef<LabelPicker, LabelPickerResult>>(MatBottomSheetRef, { optional: true });
  private readonly data = (inject(MAT_DIALOG_DATA, { optional: true }) ?? inject(MAT_BOTTOM_SHEET_DATA, { optional: true }) ?? { all: [] }) as LabelPickerData;

  protected readonly max = LABELS_PER_EXPENSE;
  protected readonly dates = tripDates;
  protected readonly loaded = this.service.loaded;
  protected readonly query = signal('');
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  protected readonly error = signal('');
  private readonly on = linkedSignal<ReadonlySet<string>>(() => new Set(this.embedded() ? this.ids() : this.data.all));
  private readonly some = signal<ReadonlySet<string>>(new Set(this.data.some));
  protected readonly full = computed(() => this.on().size >= LABELS_PER_EXPENSE);

  /** The running trip first, finished trips last, else A to Z. */
  private readonly sorted = computed(() => {
    const rank = { during: 0, before: 1, after: 2 };
    return this.service
      .labels()
      .map((l) => ({ l, rank: l.trip ? rank[tripPhase(l.trip)] : 1 }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ l }) => l);
  });
  private readonly typed = computed(() => this.query().trim().replace(/\s+/g, ' '));
  protected readonly shown = computed(() => {
    const q = this.typed().toLowerCase();
    return q ? this.sorted().filter((l) => l.name.toLowerCase().includes(q)) : this.sorted();
  });
  private readonly exact = computed(() => this.shown().find((l) => l.name.toLowerCase() === this.typed().toLowerCase()));
  /** Typed and not there yet → "Make …". */
  protected readonly newName = computed(() => (this.loaded() && this.typed() && !this.exact() ? this.typed() : ''));
  /** One per name: the same try twice makes one label. */
  private request = { name: '', id: '' };

  constructor() {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.service.refresh().subscribe({ error: () => this.failed.set(!this.loaded()) });
  }

  protected stateOf(id: string): 'on' | 'some' | 'off' {
    return this.on().has(id) ? 'on' : this.some().has(id) ? 'some' : 'off';
  }

  protected search(text: string): void {
    this.query.set(text);
    this.error.set('');
  }

  protected toggle(id: string): void {
    const on = new Set(this.on());
    if (!on.delete(id)) on.add(id);
    this.on.set(on);
    this.some.update((some) => new Set([...some].filter((x) => x !== id)));
    if (this.embedded()) this.changed.emit(this.known(on));
  }

  /** Enter: tick the one that was typed, or make it. */
  protected enter(): void {
    const exact = this.exact();
    if (exact) {
      if (!this.on().has(exact.id) && !this.full()) this.toggle(exact.id);
      this.query.set('');
    } else if (this.newName()) this.make();
  }

  protected make(): void {
    const name = this.newName();
    if (!name || this.saving() || this.full()) return;
    if (this.request.name !== name) this.request = { name, id: newRequestId() };
    this.busy(true);
    this.service.create({ name }, this.request.id, skipErrorSnackbar()).subscribe({
      next: (label) => {
        this.busy(false);
        this.toggle(label.id);
        this.query.set('');
      },
      error: (err: HttpErrorResponse) => {
        this.busy(false);
        // Made meanwhile (somebody else, or the first try whose answer got lost): it is in the list now.
        if (err.status === 409) this.load();
        this.error.set(err.error?.errors?.name ?? errorMessage(err));
      },
    });
  }

  protected done(): void {
    const result = { on: this.known(this.on()), some: this.known(this.some()) };
    this.dialogRef?.close(result);
    this.sheetRef?.dismiss(result);
  }

  /** Without labels deleted meanwhile. */
  private known(ids: ReadonlySet<string>): string[] {
    const known = new Set(this.service.labels().map((l) => l.id));
    return [...ids].filter((id) => !this.loaded() || known.has(id));
  }

  private busy(on: boolean): void {
    this.saving.set(on);
    if (this.embedded()) return; // the window around it belongs to the form
    if (this.dialogRef) this.dialogRef.disableClose = on;
    if (this.sheetRef) this.sheetRef.disableClose = on;
  }
}
