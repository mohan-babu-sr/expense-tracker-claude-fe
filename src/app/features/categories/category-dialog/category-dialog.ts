import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, filter, of, startWith } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { CATEGORY_COLORS, CATEGORY_ICONS, colorName, iconName } from '../../../shared/constants';
import { Category, CategoryInput } from '../../../shared/models';

export interface CategoryDialogData {
  /** Present = edit mode. */
  category?: Category;
  /** Names already in use — instant duplicate check before hitting the server. */
  existingNames: string[];
  /** R42 AC2 (v12): name of the group's current not-counted category (null = none) — for the Switch dialog. */
  notCountedName?: string | null;
}

/** Case-insensitive "name already exists" check (R5 AC2). The server enforces it too (409). */
function uniqueNameValidator(existing: string[]): ValidatorFn {
  const taken = new Set(existing.map((n) => n.trim().toLowerCase()));
  return (control: AbstractControl): ValidationErrors | null =>
    taken.has(String(control.value ?? '').trim().toLowerCase()) ? { duplicate: true } : null;
}

/**
 * Add / edit a category: name, icon picker, color picker, live preview (R5 AC2).
 * Closes with the saved Category, or undefined when cancelled.
 */
@Component({
  selector: 'app-category-dialog',
  standalone: false,
  templateUrl: './category-dialog.html',
  styleUrl: './category-dialog.scss',
})
export class CategoryDialog {
  private readonly data = inject<CategoryDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<CategoryDialog, Category>>(MatDialogRef);
  private readonly categoryService = inject(CategoryService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly groupService = inject(GroupService);
  protected readonly isOwner = inject(AuthService).isOwner;
  /** R43 AC1 off → the switch is kept, but nothing is left out right now; the hint says so. */
  protected readonly excludeOn = this.groupService.excludeNotCounted;

  protected readonly icons = CATEGORY_ICONS;
  protected readonly colors = CATEGORY_COLORS;
  protected readonly colorName = colorName;
  protected readonly iconName = iconName;
  protected readonly isEdit = !!this.data.category;
  protected readonly isSystem = !!this.data.category?.isSystem;
  /** R42 AC1: the switch's starting state (true = counted). */
  private readonly initiallyCounted = !this.data.category?.notCounted;
  protected readonly saving = signal(false);

  // When editing, the category's own name is not a "duplicate".
  private readonly otherNames = this.data.existingNames.filter(
    (n) => n.toLowerCase() !== this.data.category?.name.toLowerCase(),
  );

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [
      this.data.category?.name ?? '',
      [Validators.required, Validators.maxLength(30), uniqueNameValidator(this.otherNames)],
    ],
    icon: [this.data.category?.icon ?? CATEGORY_ICONS[0], Validators.required],
    color: [this.data.category?.color ?? CATEGORY_COLORS[0], Validators.required],
    // R42 AC1: owner only, never for "Other" — disabled otherwise (the server refuses too: 403 / 400).
    countInTotals: [{ value: this.initiallyCounted, disabled: !this.isOwner() || this.isSystem }],
  });

  /** Live preview of the chip as the user types/picks. */
  private readonly value = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), {
    requireSync: true,
  });
  protected readonly preview = computed<Category>(() => ({
    id: 'preview',
    name: this.value().name?.trim() || 'New category',
    icon: this.value().icon ?? CATEGORY_ICONS[0],
    color: this.value().color ?? CATEGORY_COLORS[0],
    isDefault: false,
    isSystem: false,
  }));

  protected nameError(): string {
    const errors = this.form.controls.name.errors;
    if (errors?.['required']) return 'Name is required';
    if (errors?.['maxlength']) return 'Name must be at most 30 characters';
    if (errors?.['duplicate']) return 'A category with this name already exists';
    if (errors?.['server']) return errors['server'];
    return '';
  }

  protected save(): void {
    if (this.form.invalid || this.saving()) return;
    const { countInTotals, ...raw } = this.form.getRawValue();
    const input: CategoryInput = { ...raw, name: raw.name.trim() };
    const changed = countInTotals !== this.initiallyCounted;
    if (changed) input.countInTotals = countInTotals; // only a CHANGE is sent (members' edits never carry it)

    // R42 AC2–AC3: confirm first when the change moves numbers or replaces the current not-counted category.
    const other = this.data.notCountedName && this.data.notCountedName !== this.data.category?.name ? this.data.notCountedName : null;
    this.confirmCountChange(changed, countInTotals, input.name, other)
      .pipe(filter(Boolean))
      .subscribe(() => this.send({ ...input, ...(changed && !countInTotals && other ? { replaceNotCounted: true } : {}) }));
  }

  /**
   * R42 AC2–AC3 (design §21.4): one dialog that says everything — the switch of category (if any), how many
   * expenses change (past months too) and that a category budget goes. Emits true right away when there is
   * nothing worth confirming (a new category, or no expenses and no other not-counted category).
   */
  private confirmCountChange(changed: boolean, counted: boolean, name: string, other: string | null): Observable<boolean> {
    if (!changed) return of(true);
    const n = this.data.category?.expenseCount ?? 0;
    const expenses = `${n} expense${n === 1 ? '' : 's'}`;
    if (counted) {
      if (n === 0) return of(true);
      return ConfirmDialog.open(this.dialog, {
        title: `Count "${name}" again?`,
        message: `${expenses} will count in totals again, including past months.`,
        confirmText: 'Count again',
        destructive: false,
      });
    }
    const impact = [
      n > 0 ? `${expenses} will no longer count in totals, including past months.` : '',
      this.isEdit ? 'Its category budget, if it has one, will be removed.' : '',
    ].filter(Boolean).join(' ');
    if (other) {
      return ConfirmDialog.open(this.dialog, {
        title: 'Switch the not-counted category?',
        message: `"${other}" is already not counted — only one category can be. Make "${name}" the not-counted category instead? "${other}" will be counted again. ${impact}`.trim(),
        confirmText: 'Switch',
        destructive: false,
      });
    }
    if (!this.isEdit) return of(true);
    return ConfirmDialog.open(this.dialog, {
      title: `Stop counting "${name}"?`,
      message: `${impact} They still show in your lists.`,
      confirmText: 'Don’t count',
      destructive: false,
    });
  }

  private send(input: CategoryInput): void {
    this.saving.set(true);
    const request = this.data.category
      ? this.categoryService.update(this.data.category.id, input, skipErrorSnackbar())
      : this.categoryService.create(input, skipErrorSnackbar());

    request.subscribe({
      next: (saved) => {
        if (input.countInTotals !== undefined) this.groupService.refresh().subscribe({ error: () => undefined });
        this.notification.success(this.isEdit ? 'Category updated' : `Category "${saved.name}" added`);
        this.dialogRef.close(saved);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        // R42 AC2: someone else made another category the not-counted one meanwhile → ask, then re-send.
        if (err.status === 409 && err.error?.code === 'NOT_COUNTED_TAKEN') {
          const current = String(err.error?.current?.name ?? 'Another category');
          this.confirmCountChange(true, false, input.name, current)
            .pipe(filter(Boolean))
            .subscribe(() => this.send({ ...input, replaceNotCounted: true }));
          return;
        }
        // 409 duplicate / 400 validation → show under the name field; anything else → snackbar.
        const fieldMessage = err.error?.errors?.name ?? (err.status === 409 ? err.error?.message : null);
        if (fieldMessage) {
          this.form.controls.name.setErrors({ server: fieldMessage });
          this.form.controls.name.markAsTouched();
        } else {
          this.notification.error(errorMessage(err));
        }
      },
    });
  }
}
