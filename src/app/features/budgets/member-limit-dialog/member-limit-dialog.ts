import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { BudgetService } from '../../../core/services/budget.service';
import { NotificationService } from '../../../core/services/notification.service';
import { MemberBudget } from '../../../shared/models';
import { maxAmount, twoDecimals } from '../../../shared/utils/validators';

export interface MemberLimitDialogData {
  member: MemberBudget;
  /** True when the member is the signed-in owner (title says "your"). */
  isMe: boolean;
}

/** Saved → the member's new row; removed → the limit it had, so the page can offer Undo (v17.2, R77 AC4). */
export type MemberLimitDialogResult = { saved: MemberBudget } | { removed: { previous: number } };

/**
 * Set / change / remove one member's monthly limit (R15 AC1). Owner only — the page shows the button
 * only to the owner, and the API answers 403 to anyone else (R15 AC5).
 * Same layout as BudgetDialog so both budget dialogs feel the same. "Remove limit" = no limit (null).
 * It is always the limit the owner set, never the one with this month's transfers (v19.0, R98 AC4).
 */
@Component({
  selector: 'app-member-limit-dialog',
  standalone: false,
  templateUrl: './member-limit-dialog.html',
  styleUrl: './member-limit-dialog.scss',
})
export class MemberLimitDialog {
  protected readonly data = inject<MemberLimitDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<MemberLimitDialog, MemberLimitDialogResult>>(MatDialogRef);
  private readonly budgetService = inject(BudgetService);
  private readonly notification = inject(NotificationService);

  protected readonly hasLimit = this.data.member.baseLimit !== null;
  protected readonly busy = signal(false);
  protected readonly title = this.data.isMe ? 'Your monthly limit' : `Monthly limit for ${this.data.member.user.name}`;

  protected readonly form = inject(FormBuilder).group({
    limit: [this.data.member.baseLimit, [Validators.required, Validators.min(0.01), maxAmount, twoDecimals]],
  });

  protected limitError(): string {
    const e = this.form.controls.limit.errors;
    if (e?.['required']) return 'Limit is required';
    if (e?.['min']) return 'Limit must be greater than 0';
    if (e?.['decimals']) return 'Use at most 2 decimals (paise)';
    if (e?.['tooLarge']) return 'Amount is too large (max ₹100 crore)';
    return 'Enter a valid amount';
  }

  protected save(): void {
    if (this.form.invalid || this.busy()) return;
    this.send(Number(this.form.getRawValue().limit), this.hasLimit ? 'Limit updated' : 'Limit set');
  }

  /** The page shows "Limit removed · Undo" (R77 AC4), so no snackbar here. */
  protected remove(): void {
    const previous = this.data.member.baseLimit;
    if (previous === null || this.busy()) return;
    this.send(null, null, previous);
  }

  private send(limit: number | null, message: string | null, removed?: number): void {
    this.busy.set(true);
    this.budgetService.setMemberLimit(this.data.member.user.id, limit).subscribe({
      next: (row) => {
        if (message) this.notification.success(message);
        this.dialogRef.close(removed === undefined ? { saved: row } : { removed: { previous: removed } });
      },
      error: () => this.busy.set(false), // snackbar shown by the error interceptor
    });
  }
}
