import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { errorMessage } from '../../../core/interceptors/error.interceptor';
import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';
import { Category } from '../../../shared/models';

export interface DeleteCategoryDialogData {
  category: Category;
  /** All categories of the group, as the page shows them. */
  categories: Category[];
}

/**
 * Delete a category that expenses use (v18.2, R89 AC12): the owner chooses where everyone's expenses go and it is deleted in
 * the same step; a member reads that the owner can do it. Closes with the chosen category's name when done.
 */
@Component({
  selector: 'app-delete-category-dialog',
  standalone: false,
  templateUrl: './delete-category-dialog.html',
  styleUrl: './delete-category-dialog.scss',
})
export class DeleteCategoryDialog {
  private readonly data = inject<DeleteCategoryDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DeleteCategoryDialog, string>>(MatDialogRef);
  private readonly categoryService = inject(CategoryService);
  private readonly notification = inject(NotificationService);
  private readonly excludeOn = inject(GroupService).excludeNotCounted;

  protected readonly isOwner = inject(AuthService).isOwner;
  protected readonly category = this.data.category;
  protected readonly uses = `${this.category.expenseCount} ${this.category.expenseCount === 1 ? 'expense uses' : 'expenses use'} it`;
  protected readonly targets = this.data.categories.filter((c) => c.id !== this.category.id);
  protected readonly target = signal<Category | null>(null);
  protected readonly missing = signal(false);
  protected readonly saving = signal(false);

  /** Moving into or out of the not-counted category changes the totals: said before it happens. */
  protected readonly totalsNote = computed(() => {
    const to = this.target();
    if (!to || !this.excludeOn() || !!to.notCounted === !!this.category.notCounted) return '';
    return to.notCounted ? `${to.name} is not counted: these expenses leave your totals.` : 'These expenses will count in your totals.';
  });

  static open(dialog: MatDialog, data: DeleteCategoryDialogData): Observable<string | undefined> {
    return dialog
      .open<DeleteCategoryDialog, DeleteCategoryDialogData, string>(DeleteCategoryDialog, {
        data,
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
      })
      .afterClosed();
  }

  protected choose(id: string): void {
    this.target.set(this.targets.find((c) => c.id === id) ?? null);
    this.missing.set(false);
  }

  protected save(): void {
    const to = this.target();
    if (this.saving()) return;
    if (!to) {
      this.missing.set(true);
      return;
    }
    this.busy(true);
    this.categoryService.delete(this.category.id, to.id, skipErrorSnackbar()).subscribe({
      next: () => this.dialogRef.close(to.name),
      error: (err: HttpErrorResponse) => {
        this.busy(false);
        this.notification.error(errorMessage(err));
      },
    });
  }

  private busy(on: boolean): void {
    this.saving.set(on);
    this.dialogRef.disableClose = on;
  }
}
