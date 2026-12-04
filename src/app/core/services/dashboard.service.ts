import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { Dashboard, MonthRecap } from '../../shared/models';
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
}
