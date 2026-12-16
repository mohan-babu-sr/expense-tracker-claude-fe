import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { GroupService } from '../../../core/services/group.service';
import { NotificationService } from '../../../core/services/notification.service';

/**
 * The row's value (design §34.3), the same on the hub and in Members & invites: switched off → "Off"; none set →
 * "None chosen"; else the category's name ('' while the categories are still loading).
 */
export function notCountedValue(excludeOn: boolean, categoryId: string | null, categories: readonly { id: string; name: string }[]): string {
  if (!excludeOn) return 'Off';
  if (!categoryId) return 'None chosen';
  return categories.find((c) => c.id === categoryId)?.name ?? '';
}

/**
 * Settings › Not-counted category (R74 AC8, design §34.6; rules of R42 / R43 AC1 unchanged): the category's name (or
 * "None chosen" with a link to Categories) and "Leave it out of totals". Owner only — a member sees it read-only
 * (the API answers 403 for members anyway). Bottom sheet on the phone, dialog elsewhere (the house opener).
 */
@Component({
  selector: 'app-not-counted-sheet',
  standalone: false,
  templateUrl: './not-counted-sheet.html',
  styleUrls: ['../settings-dialog.scss', './not-counted-sheet.scss'],
})
export class NotCountedSheet {
  private readonly groupService = inject(GroupService);
  private readonly notification = inject(NotificationService);
  private readonly dialogRef = inject(MatDialogRef<NotCountedSheet>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<NotCountedSheet>, { optional: true });

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(NotCountedSheet, { ariaLabel: 'Not-counted category' });
    else dialog.open(NotCountedSheet, { width: '440px', maxWidth: 'calc(100vw - 32px)', ariaLabelledBy: 'not-counted-title' });
  }

  protected readonly isOwner = inject(AuthService).isOwner;
  protected readonly excludeOn = this.groupService.excludeNotCounted;
  protected readonly saving = signal(false);
  private readonly categories = toSignal(inject(CategoryService).getAll(), { initialValue: [] });
  /** null = none chosen; '' while the categories are still loading. */
  protected readonly name = computed(() => {
    const id = this.groupService.notCountedCategoryId();
    return id ? (this.categories().find((c) => c.id === id)?.name ?? '') : null;
  });

  /** The server is the truth — on error the group (and so the switch) is read again. */
  protected setExclude(on: boolean): void {
    this.saving.set(true);
    this.groupService.updateSettings(on).subscribe({
      next: () => {
        this.saving.set(false);
        this.notification.success(on ? 'Not-counted expenses are left out of totals' : 'Not-counted expenses now count in totals');
      },
      error: () => {
        this.saving.set(false);
        this.groupService.refresh().subscribe({ error: () => undefined });
      },
    });
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }
}
