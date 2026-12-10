import { LiveAnnouncer } from '@angular/cdk/a11y';
import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { Component, ElementRef, afterNextRender, inject, Injector } from '@angular/core';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { LayoutService } from '../../../core/services/layout.service';
import { cardById } from '../dashboard-cards';
import { DashboardLayoutService } from '../dashboard-layout.service';

/**
 * v14.1 Customise (R51 AC1–AC3, design §25.6): show / hide switch + Move up / Move down for every card; on a
 * device with a mouse the rows can also be dragged. Changes apply at once (no Save). A dialog on tablet / laptop,
 * a bottom sheet on the phone — the same component either way.
 */
@Component({
  selector: 'app-customise-dialog',
  standalone: false,
  templateUrl: './customise-dialog.html',
  styleUrl: './customise-dialog.scss',
})
export class CustomiseDialog {
  protected readonly layout = inject(DashboardLayoutService);
  private readonly dialogRef = inject(MatDialogRef<CustomiseDialog>, { optional: true });
  private readonly sheetRef = inject(MatBottomSheetRef<CustomiseDialog>, { optional: true });
  private readonly announcer = inject(LiveAnnouncer);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  /** Dragging only with a mouse: on touch a drag would fight the list's scrolling (the buttons do the job). */
  protected readonly canDrag = inject(LayoutService).hasHover();

  static open(dialog: MatDialog, sheet: MatBottomSheet, phone: boolean): void {
    if (phone) sheet.open(CustomiseDialog, { ariaLabel: 'Customise dashboard' });
    else dialog.open(CustomiseDialog, { width: '480px', maxWidth: 'calc(100vw - 32px)', ariaLabelledBy: 'customise-title' });
  }

  protected label(id: string): string {
    return cardById(id)?.label ?? id;
  }

  protected icon(id: string): string {
    return cardById(id)?.icon ?? 'dashboard';
  }

  protected move(id: string, delta: -1 | 1, button: 'up' | 'down'): void {
    this.layout.move(id, delta);
    this.afterMove(id, button);
  }

  protected drop(event: CdkDragDrop<string[]>): void {
    const id = this.layout.order()[event.previousIndex];
    this.layout.moveTo(event.previousIndex, event.currentIndex);
    if (id) this.announce(id);
  }

  protected reset(): void {
    this.layout.reset();
    this.announcer.announce('Dashboard reset: standard order, every card shown');
  }

  protected close(): void {
    this.dialogRef?.close();
    this.sheetRef?.dismiss();
  }

  /**
   * Moving a row moves its DOM node, which drops keyboard focus — put it back on the same button (or the other
   * one when the row reached an end), then say where the card is now.
   */
  private afterMove(id: string, button: 'up' | 'down'): void {
    this.announce(id);
    afterNextRender(
      () => {
        const row = this.host.nativeElement.querySelector<HTMLElement>(`[data-card="${id}"]`);
        const order = this.layout.order();
        const atEnd = button === 'up' ? order[0] === id : order.at(-1) === id;
        row?.querySelector<HTMLElement>(`[data-move="${atEnd ? (button === 'up' ? 'down' : 'up') : button}"]`)?.focus();
      },
      { injector: this.injector },
    );
  }

  private announce(id: string): void {
    const order = this.layout.order();
    this.announcer.announce(`${this.label(id)} moved to position ${order.indexOf(id) + 1} of ${order.length}`);
  }
}
