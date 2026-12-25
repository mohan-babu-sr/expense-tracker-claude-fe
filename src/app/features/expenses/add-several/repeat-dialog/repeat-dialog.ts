import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { EARLIEST_DATE, fromIsoDate, todayIso } from '../../../../shared/utils/date.utils';
import { RepeatMode, daysBetween, repeatDates } from '../repeat-rows';

export interface RepeatDialogData {
  /** The row's own date — the first day of the range (and the row itself becomes that day). */
  from: string;
  /** How many more rows still fit on the page (100 at most in all). */
  room: number;
  /** "Milk ₹60" — what's being repeated, for the title. */
  what: string;
}

const MODES: { value: RepeatMode; label: string }[] = [
  { value: 'every', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekends', label: 'Weekends' },
  { value: 'pick', label: 'Pick days' },
];

/**
 * Repeat… (R55 AC3, design §25.8): one row per day from–to — every day, weekdays, weekends or picked days. Says
 * "Creates 7 rows" before anything happens. Returns the dates (the row itself takes the first).
 */
@Component({
  selector: 'app-repeat-dialog',
  standalone: false,
  templateUrl: './repeat-dialog.html',
  styleUrl: './repeat-dialog.scss',
})
export class RepeatDialog {
  protected readonly data = inject<RepeatDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<RepeatDialog, string[]>>(MatDialogRef);
  protected readonly today = todayIso();
  protected readonly earliest = EARLIEST_DATE;
  protected readonly modes = MODES;

  protected readonly from = signal(this.data.from);
  /** A week by default, never past today. */
  protected readonly to = signal(minIso(addDays(this.data.from, 6), this.today));
  protected readonly mode = signal<RepeatMode>('every');
  protected readonly picked = signal<ReadonlySet<string>>(new Set());

  protected readonly rangeDays = computed(() => daysBetween(this.from(), this.to()));
  protected readonly dates = computed(() => repeatDates(this.from(), this.to(), this.mode(), this.picked()));
  /** New rows besides the one being repeated. */
  protected readonly extra = computed(() => Math.max(this.dates().length - 1, 0));
  protected readonly fits = computed(() => this.extra() <= this.data.room);
  protected readonly rangeError = computed(() => {
    if (!this.from() || !this.to()) return 'Choose both dates';
    if (this.from() < EARLIEST_DATE) return 'Pick dates from the year 2000 on';
    if (this.to() > this.today) return 'The last day can’t be in the future';
    if (this.to() < this.from()) return 'The last day is before the first';
    if (this.rangeDays().length > 92) return 'At most 3 months at a time';
    return '';
  });
  protected readonly canCreate = computed(() => !this.rangeError() && this.dates().length > 0 && this.fits());

  protected dayLabel(iso: string): string {
    return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(fromIsoDate(iso));
  }

  protected toggle(iso: string): void {
    const next = new Set(this.picked());
    if (next.has(iso)) next.delete(iso);
    else next.add(iso);
    this.picked.set(next);
  }

  protected create(): void {
    if (this.canCreate()) this.ref.close(this.dates());
  }

  static open(dialog: MatDialog, data: RepeatDialogData): Observable<string[] | undefined> {
    return dialog
      .open<RepeatDialog, RepeatDialogData, string[]>(RepeatDialog, { data, width: '480px', maxWidth: 'calc(100vw - 32px)' })
      .afterClosed();
  }
}

function addDays(iso: string, n: number): string {
  const d = fromIsoDate(iso);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function minIso(a: string, b: string): string {
  return a < b ? a : b;
}
