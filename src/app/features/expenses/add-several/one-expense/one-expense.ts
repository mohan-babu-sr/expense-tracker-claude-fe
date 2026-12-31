import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../../../../core/services/auth.service';
import { CardService } from '../../../../core/services/card.service';
import { GroupService } from '../../../../core/services/group.service';
import { LabelService } from '../../../../core/services/label.service';
import { ChoiceTile } from '../../../../shared/components/choice-tiles/choice-tiles';
import { FormInline } from '../../../../shared/components/form/form-inline';
import { PAYMENT_METHOD_MAP } from '../../../../shared/constants';
import { Category } from '../../../../shared/models';
import { cardDigits, cardName } from '../../../../shared/utils/card-text';
import { dayLabel } from '../../../../shared/utils/date.utils';
import { Paid, billOf } from '../../../../shared/utils/payment-key';
import { Column, MAX_ROWS, RowGroup } from '../add-several-rows';

/**
 * One expense of Add several (v24.0, R119 AC11, design §78.7), the rows of Add expense: the whole screen on the phone (`page`), inside
 * the list on a tablet (`inline`), beside it on a laptop (`panel`). It edits the page's own row (FormGroup), so the list follows while
 * you type. Every field has `data-cell="row:column"`: the page's Enter, Ctrl+D and paste find it there.
 */
@Component({
  selector: 'app-one-expense',
  standalone: false,
  templateUrl: './one-expense.html',
  styleUrl: './one-expense.scss',
})
export class OneExpense {
  readonly kind = input.required<'page' | 'inline' | 'panel'>();
  readonly row = input.required<RowGroup>();
  /** 0-based position in the list. */
  readonly index = input.required<number>();
  readonly total = input.required<number>();
  /** What is wrong with a field, or "". */
  readonly message = input.required<(row: RowGroup, field: Column) => string>();
  readonly known = input.required<{ all: Category[]; recent: string[] }>();
  readonly closed = output<void>();
  readonly next = output<void>();
  readonly removed = output<void>();
  readonly repeat = output<void>();
  readonly duplicate = output<void>();

  private readonly me = inject(AuthService).userMe()?.user.id;
  private readonly members = inject(GroupService).members;
  private readonly cards = inject(CardService).choices;
  private readonly labelService = inject(LabelService);
  private readonly value = signal<ReturnType<RowGroup['getRawValue']> | null>(null);

  protected readonly title = computed(() => `Expense ${this.index() + 1} of ${this.total()}`);
  protected readonly last = computed(() => this.index() === this.total() - 1);
  protected readonly full = computed(() => this.total() >= MAX_ROWS);
  protected readonly category = computed(() => this.known().all.find((c) => c.id === this.value()?.categoryId));
  protected readonly date = computed(() => (this.value()?.date ? dayLabel(this.value()!.date) : ''));
  protected readonly payer = computed(() => this.members().find((m) => m.id === this.value()?.userId));
  protected readonly payerName = computed(() => (this.payer()?.id === this.me ? 'You' : (this.payer()?.name ?? '')));
  protected readonly payment = computed(() => (this.value()?.paymentMethod ? PAYMENT_METHOD_MAP[this.value()!.paymentMethod!] : null));
  protected readonly labels = computed(() =>
    this.labelService
      .of(this.value()?.labelIds)
      .map((l) => l.name)
      .join(', '),
  );
  protected readonly payerTiles = computed<ChoiceTile[]>(() =>
    this.members().map((m) => ({ id: m.id, label: m.id === this.me ? 'You' : m.name, userId: m.id, userName: m.name })),
  );
  private readonly card = computed(() => (this.value()?.paymentMethod === 'Card' && this.cards().find((c) => c.id === this.value()?.cardId)) || null);
  protected readonly paymentText = computed(() => (this.card() ? cardName(this.card()!) : (this.payment()?.label ?? '')));
  protected readonly cardTail = computed(() => (this.card() ? cardDigits(this.card()!) : ''));
  protected readonly billHint = computed(() => (this.card() ? billOf(this.card()!, this.value()!.date, this.payerName() === 'You') : ''));

  constructor() {
    this.labelService.refresh().subscribe({ error: () => undefined });
    effect((onCleanup) => {
      const row = this.row();
      this.value.set(row.getRawValue());
      const sub = row.valueChanges.subscribe(() => this.value.set(row.getRawValue()));
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected set(field: 'categoryId' | 'date' | 'userId', value: string): void {
    this.change(field, value);
  }

  protected setPayment({ paymentMethod, cardId }: Paid): void {
    this.change('cardId', cardId);
    this.change('paymentMethod', paymentMethod);
  }

  protected setLabels(ids: string[]): void {
    this.change('labelIds', ids);
  }

  /** Esc closes what is open here, the expense last. */
  protected escape(event: Event, shell: FormInline): void {
    event.stopPropagation();
    if (shell.padOpen()) shell.closePad();
    else if (shell.open()) (shell.open() as { close(): void }).close();
    else this.closed.emit();
  }

  private change<K extends keyof RowGroup['controls']>(field: K, value: ReturnType<RowGroup['getRawValue']>[K]): void {
    const control = this.row().controls[field] as unknown as { setValue(v: unknown): void; markAsDirty(): void };
    control.setValue(value);
    control.markAsDirty();
  }
}
