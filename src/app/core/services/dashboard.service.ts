import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { Dashboard, Insight, MonthRecap, RunningTotals, SetupStatus } from '../../shared/models';
import { SKIP_ERROR_SNACKBAR, SKIP_LOADING } from '../interceptors/http-context.tokens';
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
   * Last month's recap while today is the 1st–7th (R32 AC2); null otherwise (the server answers 204).
   * Quiet: it's an extra, so no spinner and no error snackbar — a failure just means no card.
   */
  recap(): Observable<MonthRecap | null> {
    const context = new HttpContext().set(SKIP_LOADING, true).set(SKIP_ERROR_SNACKBAR, true);
    return this.http.get<MonthRecap | null>(`${API_URL}/dashboard/recap`, { context, observe: 'response' }).pipe(
      map((res) => (res.status === 204 ? null : res.body)),
      catchError(() => of(null)),
    );
  }

  /**
   * v14.1 (design §25.5): the extra cards' data. Quiet like the recap — an extra, so no spinner and no error
   * snackbar; a failure just means the card doesn't show.
   */
  insights(month: string): Observable<Insight[]> {
    return this.http
      .get<{ items: Insight[] }>(`${API_URL}/dashboard/insights`, { params: { month }, context: this.quiet() })
      .pipe(map((r) => r.items), catchError(() => of([])));
  }

  running(month: string): Observable<RunningTotals | null> {
    return this.http
      .get<RunningTotals>(`${API_URL}/dashboard/running`, { params: { month }, context: this.quiet() })
      .pipe(catchError(() => of(null)));
  }

  setup(): Observable<SetupStatus | null> {
    return this.http.get<SetupStatus>(`${API_URL}/me/setup`, { context: this.quiet() }).pipe(catchError(() => of(null)));
  }

  private quiet(): HttpContext {
    return new HttpContext().set(SKIP_LOADING, true).set(SKIP_ERROR_SNACKBAR, true);
  }
}
