import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { merge, switchMap } from 'rxjs';
import { ExpenseEventsService } from '../../../core/services/expense-events.service';
import { LabelService } from '../../../core/services/label.service';
import { NotificationService } from '../../../core/services/notification.service';
import { RefreshService } from '../../../core/services/refresh.service';
import { LabelFormService } from '../../../shared/components/label-form/label-form.service';
import { Label } from '../../../shared/models';

/** Categories › Labels (v22.0, R114 AC13): all labels; rename, make it a trip, delete with Undo. */
@Component({
  selector: 'app-labels-tab',
  standalone: false,
  templateUrl: './labels-tab.html',
  styleUrl: './labels-tab.scss',
})
export class LabelsTab {
  protected readonly labels = inject(LabelService);
  private readonly forms = inject(LabelFormService);
  private readonly notification = inject(NotificationService);
  protected readonly failed = signal(false);
  private deleting = false;

  constructor() {
    this.load();
    const events = inject(ExpenseEventsService);
    merge(events.added$, events.changed$, inject(RefreshService).refresh$)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  protected load(): void {
    this.failed.set(false);
    this.labels.refresh().subscribe({ error: () => this.failed.set(!this.labels.loaded()) });
  }

  /** Also the page header's button. */
  add(): void {
    this.forms.open({ trip: false }).subscribe();
  }

  protected edit(label: Label, trip: boolean): void {
    this.forms.open({ label, trip }).subscribe();
  }

  /** No question first: Undo brings it back, on the same expenses. */
  protected remove(label: Label): void {
    if (this.deleting) return;
    this.deleting = true;
    this.labels
      .delete(label.id)
      .pipe(
        switchMap(() => {
          this.deleting = false;
          return this.notification.undo(`“${label.name}” deleted`);
        }),
        switchMap(() => this.labels.restore(label.id)),
      )
      .subscribe({
        next: () => this.notification.success(`“${label.name}” is back`),
        error: () => {
          this.deleting = false; // message shown by the interceptor
          this.load();
        },
      });
  }
}
