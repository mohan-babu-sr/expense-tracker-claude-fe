import { DatePipe } from '@angular/common';
import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import { REPEAT_LABELS } from '../../constants';
import { Upcoming, UpcomingOutcome } from '../../models';
import { dueLevel } from '../../pipes/days-left.pipe';
import { daysUntil } from '../../utils/date.utils';

/** R87 AC7: what happened to the money. */
export const OUTCOME_WORDS: Readonly<Record<UpcomingOutcome, string>> = {
  added: 'Added to Expenses',
  not_counted: 'Added, not counted',
  not_added: 'Not added to Expenses',
  skipped: 'Skipped',
  regular: 'Paid as a regular payment',
};

/**
 * One upcoming payment as a row (R14 AC2; v18.1 R87 AC1, AC7):
 *
 *   [avatar]  Internet                      ₹999  (✓)
 *             In 2 days · 25 Dec · Monthly
 *
 * The days left are words first; overdue / soon also get the status colour (NFR5). A done one can't be opened and says
 * when and what happened: "1 Dec · Added to Expenses", with the amount that was really paid.
 */
@Component({
  selector: 'app-upcoming-item',
  standalone: false,
  templateUrl: './upcoming-item.html',
  styleUrl: './upcoming-item.scss',
})
export class UpcomingItem {
  readonly item = input.required<Upcoming>();

  /** v18.3 (R90 AC1): a done one I can still take back. */
  readonly undoable = input(false);

  readonly edit = output<Upcoming>();
  readonly done = output<Upcoming>();
  readonly undo = output<Upcoming>();

  private readonly datePipe = new DatePipe(inject(LOCALE_ID));

  protected readonly isDone = computed(() => !!this.item().doneAt);
  protected readonly level = computed(() => dueLevel(this.item().dueDate));
  protected readonly dueText = computed(() => this.day(this.item().dueDate));
  protected readonly repeatText = computed(() => (this.item().repeat === 'none' ? '' : REPEAT_LABELS[this.item().repeat]));
  protected readonly amount = computed(() => (this.isDone() ? (this.item().paidAmount ?? this.item().amount) : this.item().amount));

  protected readonly doneText = computed(() => {
    const { doneAt, outcome } = this.item();
    return doneAt ? `${this.day(doneAt)} · ${outcome ? OUTCOME_WORDS[outcome] : 'Done'}` : '';
  });

  /** "25 Dec", with the year only when it is more than half a year away (v23.2, R117 AC4). */
  private day(date: string): string {
    const near = Math.abs(daysUntil(date.slice(0, 10))) <= 183;
    return this.datePipe.transform(date, near ? 'd MMM' : 'd MMM y') ?? '';
  }
}
