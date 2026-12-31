import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { Upcoming, UpcomingDoneInput, UpcomingDoneResult, UpcomingInput } from '../../shared/models';
import { onceHeaders } from '../../shared/utils/request-id';
import { quietContext } from '../interceptors/http-context.tokens';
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

  /** `requestId`: the same for every try, so a repeat makes no second one (R103). */
  create(input: UpcomingInput, requestId: string, context?: HttpContext): Observable<Upcoming> {
    return this.announce(this.http.post<Upcoming>(this.url, input, { context, headers: onceHeaders(requestId) }));
  }

  update(id: string, input: UpcomingInput, context?: HttpContext): Observable<Upcoming> {
    return this.announce(this.http.put<Upcoming>(`${this.url}/${id}`, input, { context }));
  }

  /** The regular payment with this name in the month of `date`, or null (v26.2, R126 AC4). */
  inRegular(title: string, date: string): Observable<{ name: string } | null> {
    return this.http.get<{ name: string } | null>(`${this.url}/in-regular`, { params: { title, date }, context: quietContext() });
  }

  delete(id: string): Observable<void> {
    return this.announce(this.http.delete<void>(`${this.url}/${id}`));
  }

  restore(id: string): Observable<Upcoming> {
    return this.announce(this.http.post<Upcoming>(`${this.url}/${id}/restore`, {}));
  }

  /** Mark done, with what to do with the money (R87 AC2); a repeating item also returns its next occurrence. */
  done(id: string, input: UpcomingDoneInput, context?: HttpContext): Observable<UpcomingDoneResult> {
    return this.announce(this.http.post<UpcomingDoneResult>(`${this.url}/${id}/done`, input, { context }));
  }

  /** Undo of Mark done (R87 AC5): open again; the added expense and the next occurrence are taken back. */
  undoDone(id: string): Observable<Upcoming> {
    return this.announce(this.http.post<Upcoming>(`${this.url}/${id}/undo`, {}));
  }

  /** A change that went through → tell `changed$`. */
  private announce<T>(request: Observable<T>): Observable<T> {
    return request.pipe(tap(() => this.changes.next()));
  }
}
