import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, model, output, signal, viewChild } from '@angular/core';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { finalize } from 'rxjs';
import { LabelService } from '../../../core/services/label.service';
import { LabelSaver } from '../../../shared/components/label-picker/label-saver.service';
import { ExpenseFormComponent, ExpenseFormData } from '../../../shared/components/expense-form/expense-form';
import { Expense } from '../../../shared/models';
import { fromIsoDate } from '../../../shared/utils/date.utils';
import { payerName } from '../../../shared/utils/former-member';

const longDate = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Laptop detail panel (v14.3, R57, design §25.10): one expense beside the table — amount big, category, date,
 * merchant, note, payment method, Paid by — with Edit (the shared expense form, in place), Add again and Delete.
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
  /** Edit mode (the form in the panel). Two-way: the table's ✎ opens the panel straight in it. */
  readonly editing = model(false);

  readonly closed = output<void>();
  readonly saved = output<Expense>();
  readonly addAgain = output<Expense>();
  readonly delete = output<Expense>();
  /** Esc / ✕ / Cancel on a form with changes: the page asks "Discard changes?" (R57 AC3). */
  readonly cancelEdit = output<void>();

  protected readonly auth = inject(AuthService);
  protected readonly payerName = payerName; // v17.5 (R80 AC2)
  protected readonly group = inject(GroupService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly form = viewChild(ExpenseFormComponent);

  protected readonly canChange = computed(() => this.auth.canChange(this.expense()));
  protected readonly formData = computed<ExpenseFormData>(() => ({ expense: this.expense() }));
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

  hasUnsavedChanges(): boolean {
    return this.editing() && !!this.form()?.hasUnsavedChanges();
  }

  /** Puts the focus on the panel's heading (after it opens or moves), so a screen reader hears the new expense. */
  focusHeading(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.panel__title')?.focus();
  }

  protected onEscape(event: Event): void {
    // A menu, picker or dialog of its own handles Esc first (they stop it); here: leave Edit, else close.
    event.preventDefault();
    if (this.editing()) this.cancelEdit.emit();
    else this.closed.emit();
  }

  protected onSaved(e: Expense): void {
    this.editing.set(false);
    this.saved.emit(e);
  }
}
