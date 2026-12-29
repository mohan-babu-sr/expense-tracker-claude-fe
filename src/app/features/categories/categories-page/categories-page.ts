import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { filter, map, switchMap } from 'rxjs';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { GroupService } from '../../../core/services/group.service';
import { LabelService } from '../../../core/services/label.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog';
import { Category } from '../../../shared/models';
import { CategoryDialog, CategoryDialogData } from '../category-dialog/category-dialog';
import { LabelsTab } from '../labels-tab/labels-tab';
import { DeleteCategoryDialog } from '../delete-category-dialog/delete-category-dialog';

/**
 * Categories page (R5): list with expense counts, add / edit via dialog, delete with confirm; a used one asks where its
 * expenses go (v18.2, R89 AC12).
 * v22.0 (R114 AC13): a second tab Labels, `?tab=labels`.
 * Server rules are the source of truth: a 409 on delete ("used by N expenses" / system category)
 * is shown by the global error snackbar with the server's message (R5 AC3).
 */
@Component({
  selector: 'app-categories-page',
  standalone: false,
  templateUrl: './categories-page.html',
  styleUrl: './categories-page.scss',
})
export class CategoriesPage {
  private readonly categoryService = inject(CategoryService);
  private readonly notification = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly expenseEvents = inject(ExpenseEventsService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly tabs = [
    { value: 'categories', label: 'Categories' },
    { value: 'labels', label: 'Labels' },
  ];
  protected readonly tab = toSignal(this.route.queryParamMap.pipe(map((q) => (q.get('tab') === 'labels' ? 'labels' : 'categories'))), {
    requireSync: true,
  });
  protected readonly labelsTab = viewChild(LabelsTab);
  private readonly labels = inject(LabelService);

  protected select(tab: string): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { tab: tab === 'labels' ? tab : null }, replaceUrl: true });
  }

  /** R43 AC1: the "Not counted" badge only while the setting leaves it out. */
  protected readonly excludeOn = inject(GroupService).excludeNotCounted;
  protected readonly categories = signal<Category[]>([]);
  protected readonly loaded = signal(false);
  /** v6 header summary (R25 AC2): "10 categories · 2 custom". */
  protected readonly subtitle = computed(() => {
    if (this.tab() === 'labels') {
      const n = this.labels.labels().length;
      return n ? `${n} ${n === 1 ? 'label' : 'labels'}` : 'Names for expenses that belong together';
    }
    const list = this.categories();
    if (!this.loaded() || !list.length) return 'Organise your expenses your way';
    const custom = list.filter((c) => !c.isDefault).length;
    return list.length + ' categor' + (list.length === 1 ? 'y' : 'ies') + ' · ' + custom + ' custom';
  });

  constructor() {
    this.load();
  }

  /** v19.2 (R100 AC1) */
  protected readonly loadError = signal(false);

  protected load(): void {
    this.loadError.set(false);
    this.categoryService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          this.categories.set(list);
          this.loaded.set(true);
        },
        error: () => this.loadError.set(!this.loaded()), // a failed refresh keeps the list; the snackbar says why
      });
  }

  protected openDialog(category?: Category): void {
    const data: CategoryDialogData = {
      category,
      existingNames: this.categories().map((c) => c.name),
      notCountedName: this.categories().find((c) => c.notCounted)?.name ?? null, // R42 AC2: Switch dialog
    };
    this.dialog
      .open<CategoryDialog, CategoryDialogData, Category>(CategoryDialog, {
        data,
        width: '520px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter(Boolean))
      .subscribe(() => this.load());
  }

  protected confirmDelete(category: Category): void {
    if (category.expenseCount) {
      DeleteCategoryDialog.open(this.dialog, { category, categories: this.categories() })
        .pipe(filter(Boolean))
        .subscribe((target) => {
          this.notification.success(`Category "${category.name}" deleted. Its expenses are in ${target}.`);
          this.expenseEvents.notifyChanged();
          this.load();
        });
      return;
    }
    ConfirmDialog.open(this.dialog, {
      title: `Delete "${category.name}"?`,
      message: 'Its budget, if it has one, is removed too. This cannot be undone.',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.categoryService.delete(category.id)),
      )
      .subscribe({
        next: () => {
          this.notification.success(`Category "${category.name}" deleted`);
          this.load();
        },
        // 409 → interceptor shows the server message, e.g. '"Food" is used by 2 expenses and cannot be deleted'
      });
  }
}
