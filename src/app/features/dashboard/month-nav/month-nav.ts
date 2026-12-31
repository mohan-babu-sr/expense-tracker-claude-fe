import { Component, computed, inject, model } from '@angular/core';
import { Router } from '@angular/router';
import { filter } from 'rxjs';
import { ResponsiveDialogService } from '../../../core/services/responsive-dialog.service';
import { currentMonth } from '../../../shared/utils/date.utils';
import { MonthSheet } from '../month-sheet/month-sheet';

/** Home's month (R118 AC1, v23.3): the shared picker, whose name opens the months of a year, and the way back to this month. */
@Component({
  selector: 'app-month-nav',
  standalone: false,
  templateUrl: './month-nav.html',
  styleUrl: './month-nav.scss',
})
export class MonthNav {
  readonly month = model.required<string>();
  private readonly router = inject(Router);
  private readonly popups = inject(ResponsiveDialogService);
  protected readonly past = computed(() => this.month() !== currentMonth());

  protected choose(): void {
    MonthSheet.open(this.popups, this.month())
      .pipe(filter(Boolean))
      .subscribe((chosen) => {
        if (chosen.length > 4) this.month.set(chosen);
        else void this.router.navigate(['/dashboard/year'], { queryParams: { year: chosen } });
      });
  }

  protected thisMonth(): void {
    this.month.set(currentMonth());
  }
}
