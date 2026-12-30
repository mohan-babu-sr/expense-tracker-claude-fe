import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { Dashboard, Insight, MonthRecap, RunningTotals, SetupStatus, UserSetup, YearTotals } from '../../shared/models';
import { quietContext, skipErrorSnackbar } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';

/** /api/dashboard (R7, R8 AC4, R32). */
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);

  /** Everything the dashboard needs for `month` (YYYY-MM; default current) in one call. */
  get(month?: string): Observable<Dashboard> {
    return this.http.get<Dashboard>(`${API_URL}/dashboard`, { params: month ? { month } : {} });
  }

  /**
   * One month's recap (v17.9 R84 AC7: the recap notification's link); null when there is nothing for it (204).
   * The page says what went wrong itself (no error snackbar).
   */
  recap(month: string): Observable<MonthRecap | null> {
    return this.http
      .get<MonthRecap | null>(`${API_URL}/dashboard/recap`, { params: { month }, context: skipErrorSnackbar(), observe: 'response' })
      .pipe(map((res) => (res.status === 204 ? null : res.body)));
  }

  /**
   * v14.1 (design §25.5): the extra cards' data. Quiet — an extra, so no spinner and no error
   * snackbar; a failure just means the card doesn't show.
   */
  insights(month: string): Observable<Insight[]> {
    return this.http
      .get<{ items: Insight[] }>(`${API_URL}/dashboard/insights`, { params: { month }, context: quietContext() })
      .pipe(map((r) => r.items), catchError(() => of([])));
  }

  running(month: string): Observable<RunningTotals | null> {
    return this.http
      .get<RunningTotals>(`${API_URL}/dashboard/running`, { params: { month }, context: quietContext() })
      .pipe(catchError(() => of(null)));
  }

  /** The month sheet's totals (R118 AC1); null when they could not load: the months can still be chosen. */
  year(year: string): Observable<YearTotals | null> {
    return this.http.get<YearTotals>(`${API_URL}/dashboard/year`, { params: { year }, context: quietContext() }).pipe(catchError(() => of(null)));
  }

  setup(): Observable<SetupStatus | null> {
    return this.http.get<SetupStatus>(`${API_URL}/me/setup`, { context: quietContext() }).pipe(catchError(() => of(null)));
  }

  /** v19.7 (R105 AC1): how I left Get started; quiet, the caller keeps it on the device when this fails. */
  saveSetup(setup: Pick<UserSetup, 'state' | 'skipped'>): Observable<UserSetup> {
    return this.http.put<UserSetup>(`${API_URL}/me/setup`, setup, { context: quietContext() });
  }
}
