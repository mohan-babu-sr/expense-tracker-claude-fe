import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';
import { CategoryService } from '../../../core/services/category.service';
import { ExpenseService } from '../../../core/services/expense.service';
import { GroupService } from '../../../core/services/group.service';
import { LayoutService } from '../../../core/services/layout.service';
import { REMIND_OPTIONS } from '../../constants';
import { Category } from '../../models';
import { orderCategories } from '../../utils/order-categories';
import { ChoiceTile } from '../choice-tiles/choice-tiles';

/** "1 day before" breaks after "day", so the three tiles look the same. */
export const REMIND_TILES: ChoiceTile[] = REMIND_OPTIONS.map((r) => ({
  id: String(r.value),
  label: r.label.replace(' before', '\nbefore'),
  ...(r.value ? { mark: String(r.value) } : { icon: 'notifications_off' }),
}));

/** The categories as in Add expense: my most used first (R115, R119). `only` = a shorter list of them. */
@Component({
  selector: 'app-category-tiles',
  standalone: false,
  template: `<app-choice-tiles label="Category" [columns]="columns()" [tiles]="tiles()" [selectedId]="value()" (picked)="picked.emit($event)" />`,
})
export class CategoryTiles implements OnInit {
  readonly value = input<string | null>(null);
  readonly only = input<Category[] | null>(null);
  /** Handed over by a page that knows them already; else they are asked for. */
  readonly known = input<{ all: Category[]; recent: string[] } | null>(null);
  readonly picked = output<string>();

  private readonly phone = inject(LayoutService).isPhone;
  private readonly excludedId = inject(GroupService).excludedCategoryId;
  private readonly all = signal<Category[]>([]);
  private readonly recent = signal<string[]>([]);
  protected readonly columns = computed(() => (this.phone() ? 4 : 5));
  protected readonly tiles = computed<ChoiceTile[]>(() =>
    orderCategories(this.only() ?? this.known()?.all ?? this.all(), this.known()?.recent ?? this.recent(), this.excludedId()).map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color })),
  );

  private readonly categories = inject(CategoryService);
  private readonly expenses = inject(ExpenseService);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (this.known()) return;
    // Both together: the tiles must not change their places under a finger.
    forkJoin([this.categories.getChoices(), this.expenses.hints().pipe(catchError(() => of(null)))])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([all, hints]) => {
        this.recent.set(hints?.recentCategoryIds ?? []);
        this.all.set(all);
      });
  }
}
