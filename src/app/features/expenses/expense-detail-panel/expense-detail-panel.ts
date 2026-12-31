import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { finalize } from 'rxjs';
import { LabelService } from '../../../core/services/label.service';
import { LabelSaver } from '../../../shared/components/label-picker/label-saver.service';
import { Expense } from '../../../shared/models';
import { fromIsoDate } from '../../../shared/utils/date.utils';
import { fullPrice, refundDates } from '../../../shared/utils/refund';
import { payerName } from '../../../shared/utils/former-member';

const longDate = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Laptop detail panel (v14.3, R57, design §25.10): one expense beside the table — amount big, category, date,
 * merchant, note, payment method, Paid by — with Edit (v23.0: the form's window), Add again and Delete.
 * Someone else's expense is read only (R23 AC2). The page owns which expense is shown (`?expense=<id>`), moving
 * and closing; the panel only says what the user asked for.
 */
@Component({
  selector: 'app-expense-detail-panel',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './expense-detail-panel.html',
  styleUrl: './expense-detail-panel.scss',
  host: { '(keydown.escape)': 'onEscape($event)' },
})
export class ExpenseDetailPanel {
  readonly expense = input.required<Expense>();

  readonly closed = output<void>();
  readonly edit = output<Expense>();
  readonly addAgain = output<Expense>();
  readonly delete = output<Expense>();

  protected readonly auth = inject(AuthService);
  protected readonly fullPrice = fullPrice;
  protected readonly refundDates = refundDates;
  protected readonly payerName = payerName; // v17.5 (R80 AC2)
  protected readonly group = inject(GroupService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly canChange = computed(() => this.auth.canChange(this.expense()));
  protected readonly dateText = computed(() => longDate.format(fromIsoDate(this.expense().date)));
  protected readonly payer = computed(() => {
    const e = this.expense();
    return this.auth.isMine(e) ? 'You' : payerName(e.user); // v17.5 (R80 AC2)
  });

  // ---- Labels (v22.0, R114) ----
  private readonly labels = inject(LabelService);
  private readonly labelSaver = inject(LabelSaver);
  protected readonly labelNames = computed(() => this.labels.of(this.expense().labelIds).map((l) => l.name).join(', '));
  protected readonly savingLabels = signal(false);

  /** The page loads the list again (ExpenseEventsService), and with it this expense. */
  protected saveLabels(after: string[]): void {
    const { id, labelIds: before = [] } = this.expense();
    const add = after.filter((x) => !before.includes(x));
    const remove = before.filter((x) => !after.includes(x));
    if (!add.length && !remove.length) return;
    this.savingLabels.set(true);
    this.labelSaver
      .save({ ids: [id], add, remove }, () => 'Labels saved')
      .pipe(finalize(() => this.savingLabels.set(false)))
      .subscribe(() => this.savingLabels.set(false));
  }

  /** Puts the focus on the panel's heading (after it opens or moves), so a screen reader hears the new expense. */
  focusHeading(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.panel__title')?.focus();
  }

  protected onEscape(event: Event): void {
    // A menu or picker of its own handles Esc first (they stop it).
    event.preventDefault();
    this.closed.emit();
  }
}
