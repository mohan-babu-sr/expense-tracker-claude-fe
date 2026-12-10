import { Overlay } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { Component, ElementRef, Injectable, Injector, Signal, effect, inject } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { Observable } from 'rxjs';
import { LayoutService } from '../../../core/services/layout.service';
import { Category } from '../../models';
import { CategoryGrid } from './category-grid';

/**
 * What the picker shows. The lists are signals: they may still be loading when the picker opens (first Add of a
 * slow day), and the open grid fills in when they arrive.
 */
export interface CategoryPickerData {
  categories: Signal<Category[]>;
  selectedId: string | null;
  /** My most used, most used first (GET /expenses/hints → recentCategoryIds). */
  recentIds: Signal<string[]>;
  /** R42: the not-counted category — last, with its chip. */
  excludedId: string | null;
}

/** Phone / tablet: the grid in a bottom sheet (R54 AC1). */
@Component({
  selector: 'app-category-picker-sheet',
  standalone: false,
  template: `<app-category-grid
    [categories]="data.categories()"
    [selectedId]="data.selectedId"
    [recentIds]="data.recentIds()"
    [excludedId]="data.excludedId"
    (picked)="ref.dismiss($event)"
    (closed)="ref.dismiss()"
    (manage)="ref.dismiss()"
  />`,
})
export class CategoryPickerSheet {
  protected readonly data = inject<CategoryPickerData>(MAT_BOTTOM_SHEET_DATA);
  protected readonly ref = inject<MatBottomSheetRef<CategoryPickerSheet, string>>(MatBottomSheetRef);
}

/**
 * Opens the category grid (v14.2, R54, design §25.7): a bottom sheet on the phone and tablet (bar / rail), a panel
 * under the field on the laptop (side nav). Emits the picked id, or undefined when closed without a choice.
 */
@Injectable({ providedIn: 'root' })
export class CategoryPickerService {
  private readonly sheet = inject(MatBottomSheet);
  private readonly overlay = inject(Overlay);
  private readonly layout = inject(LayoutService);
  private readonly injector = inject(Injector);

  open(data: CategoryPickerData, origin: ElementRef<HTMLElement>): Observable<string | undefined> {
    if (this.layout.navMode() !== 'side') {
      return this.sheet
        .open<CategoryPickerSheet, CategoryPickerData, string>(CategoryPickerSheet, {
          data,
          ariaLabel: 'Choose a category',
          panelClass: 'category-picker-sheet',
        })
        .afterDismissed();
    }
    return this.panel(data, origin);
  }

  /** Laptop: a panel under the field (above it when there's no room), like a select's list but a grid. */
  private panel(data: CategoryPickerData, origin: ElementRef<HTMLElement>): Observable<string | undefined> {
    return new Observable<string | undefined>((subscriber) => {
      const width = Math.max(origin.nativeElement.getBoundingClientRect().width, 400);
      const ref = this.overlay.create({
        positionStrategy: this.overlay
          .position()
          .flexibleConnectedTo(origin)
          .withPositions([
            { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
            { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
          ])
          // Shrink to the room below (or above) the field rather than being pushed over it.
          .withFlexibleDimensions(true)
          .withPush(false)
          .withViewportMargin(16),
        scrollStrategy: this.overlay.scrollStrategies.reposition(),
        hasBackdrop: true,
        backdropClass: 'cdk-overlay-transparent-backdrop',
        panelClass: 'category-picker-panel',
        width,
        maxHeight: 'min(560px, 70vh)',
        minHeight: 240, // less room than this below the field → the panel opens above it
      });
      const grid = ref.attach(new ComponentPortal(CategoryGrid, null, this.injector));
      grid.setInput('selectedId', data.selectedId);
      grid.setInput('excludedId', data.excludedId);
      const lists = effect(
        () => {
          grid.setInput('categories', data.categories());
          grid.setInput('recentIds', data.recentIds());
        },
        { injector: this.injector },
      );

      let done = false;
      const finish = (id?: string) => {
        if (done) return;
        done = true;
        lists.destroy();
        ref.dispose();
        subscriber.next(id);
        subscriber.complete();
      };
      grid.instance.picked.subscribe((id) => finish(id));
      grid.instance.closed.subscribe(() => finish());
      grid.instance.manage.subscribe(() => finish());
      ref.backdropClick().subscribe(() => finish());
      // Esc anywhere in the panel (also from the search box). The top overlay gets the keys first, so the dialog
      // underneath stays open.
      ref.keydownEvents().subscribe((event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish();
        }
      });
      return () => {
        if (!done) {
          done = true;
          lists.destroy();
          ref.dispose();
        }
      };
    });
  }
}
