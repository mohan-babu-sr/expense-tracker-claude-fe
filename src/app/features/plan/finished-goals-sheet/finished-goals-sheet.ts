import { Component, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { NotificationService } from '../../../core/services/notification.service';
import { PlanService } from '../../../core/services/plan.service';
import { formPopup, popupData } from '../../../shared/components/form/form-popup';
import { FormWindow } from '../../../shared/components/form/form-window';
import { Savings, SavingsGoal } from '../../../shared/models';

/** The finished goals (v26.2, R127 AC5). Closes with the updated savings, or with the goal to delete (the tab asks). */
@Component({
  selector: 'app-finished-goals-sheet',
  standalone: false,
  templateUrl: './finished-goals-sheet.html',
  styleUrl: './finished-goals-sheet.scss',
})
export class FinishedGoalsSheet {
  protected readonly goals = popupData<SavingsGoal[]>();
  protected readonly popup = formPopup<Savings | SavingsGoal>();
  private readonly planService = inject(PlanService);
  private readonly notification = inject(NotificationService);

  static open(forms: FormWindow, goals: SavingsGoal[]): Observable<Savings | SavingsGoal | undefined> {
    return forms.open<FinishedGoalsSheet, SavingsGoal[], Savings | SavingsGoal>(FinishedGoalsSheet, { data: goals, label: 'Finished goals' });
  }

  protected reopen(goal: SavingsGoal): void {
    this.planService.reopenGoal(goal.id).subscribe((savings) => {
      this.notification.success('Goal is open again');
      this.popup.close(savings);
    });
  }
}
