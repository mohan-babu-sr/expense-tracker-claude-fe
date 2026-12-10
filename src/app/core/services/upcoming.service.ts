import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { Upcoming, UpcomingDoneResult, UpcomingInput } from '../../shared/models';
import { API_URL } from './api-url';

/** /api/upcoming (R14, design §9.2). */
@Injectable({ providedIn: 'root' })
export class UpcomingService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/upcoming`;
  private readonly changes = new Subject<void>();
  /** Fires after any Upcoming item is added, changed, removed, restored or marked done (R56 AC2: the app badge). */
  readonly changed$ = this.changes.asObservable();

  /** Open items (due date ascending) or the latest 50 done items. */
  list(status: 'open' | 'done' = 'open', context?: HttpContext): Observable<Upcoming[]> {
    return this.http.get<Upcoming[]>(this.url, { params: { status }, context });
  }

  create(input: UpcomingInput, context?: HttpContext): Observable<Upcoming> {
    return this.announce(this.http.post<Upcoming>(this.url, input, { context }));
  }

  update(id: string, input: UpcomingInput, context?: HttpContext): Observable<Upcoming> {
    return this.announce(this.http.put<Upcoming>(`${this.url}/${id}`, input, { context }));
  }

  delete(id: string): Observable<void> {
    return this.announce(this.http.delete<void>(`${this.url}/${id}`));
  }

  restore(id: string): Observable<Upcoming> {
    return this.announce(this.http.post<Upcoming>(`${this.url}/${id}/restore`, {}));
  }

  /** Mark done; a repeating item also returns its next occurrence (R14 AC5). */
  done(id: string): Observable<UpcomingDoneResult> {
    return this.announce(this.http.post<UpcomingDoneResult>(`${this.url}/${id}/done`, {}));
  }

  /** A change that went through → tell `changed$`. */
  private announce<T>(request: Observable<T>): Observable<T> {
    return request.pipe(tap(() => this.changes.next()));
  }
}
