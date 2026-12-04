import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

/**
 * "Reload your data" — pull to refresh in the installed app (R35 AC1, design §19.4).
 * The shell detects the gesture; pages that load data (Dashboard, Expenses, Upcoming, Budgets, Plan tabs) subscribe
 * and call their own load(). Pages not on screen aren't subscribed, so only the visible one reloads.
 */
@Injectable({ providedIn: 'root' })
export class RefreshService {
  private readonly subject = new Subject<void>();
  readonly refresh$: Observable<void> = this.subject.asObservable();

  refresh(): void {
    this.subject.next();
  }
}
