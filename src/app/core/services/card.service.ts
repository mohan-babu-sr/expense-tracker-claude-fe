import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { CardBill, CardChoice, CardDates, CardDetails, CardDue, CardFields, CardInput, CardList, NewCardInput, SameBill } from '../../shared/models';
import { onceHeaders } from '../../shared/utils/request-id';
import { quietContext } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/** /api/cards (v26.0, R122, design §81.4). */
@Injectable({ providedIn: 'root' })
export class CardService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/cards`;
  private readonly me = inject(AuthService).userMe;
  private readonly changes = new Subject<void>();
  /** A card, a bill or a payment changed: lists load again. */
  readonly changed$ = this.changes.asObservable();

  /** "Which card?", one list for the whole app; another account or group starts without one. */
  private readonly owner = computed(() => `${this.me()?.user.id}|${this.me()?.group?.id}`);
  private readonly state = linkedSignal<string, CardChoice[] | null>({ source: this.owner, computation: () => null });
  readonly choices = computed(() => this.state() ?? []);

  /** Asks each time a form opens: somebody may have shared a card, or a bill closed at midnight. Quiet: without cards the forms work too. */
  loadChoices(): void {
    const owner = this.owner();
    this.http.get<CardChoice[]>(`${this.url}/choices`, { context: quietContext() }).subscribe({
      next: (list) => owner === this.owner() && this.state.set(list),
      error: () => undefined,
    });
  }

  list(context?: HttpContext): Observable<CardList> {
    return this.http.get<CardList>(this.url, { context });
  }

  get(id: string, context?: HttpContext): Observable<CardDetails> {
    return this.http.get<CardDetails>(`${this.url}/${id}`, { context });
  }

  due(context?: HttpContext): Observable<CardDue[]> {
    return this.http.get<CardDue[]>(`${this.url}/due`, { context });
  }

  removed(): Observable<CardFields[]> {
    return this.http.get<CardFields[]>(`${this.url}/removed`);
  }

  bill(id: string, billId: string): Observable<{ card: CardFields; bill: CardBill; newest: boolean }> {
    return this.http.get<{ card: CardFields; bill: CardBill; newest: boolean }>(`${this.url}/${id}/bills/${billId}`);
  }

  dates(id: string, billDay: number, payDay: number): Observable<CardDates> {
    return this.http.get<CardDates>(`${this.url}/${id}/dates`, { params: { billDay, payDay }, context: quietContext() });
  }

  sameBill(name: string, last4: string): Observable<SameBill> {
    return this.http.get<SameBill>(`${this.url}/same-bill`, { params: { name, last4 }, context: quietContext() });
  }

  /** `requestId`: the same for every try, so a repeat makes no second one (R103). */
  create(input: NewCardInput, requestId: string, context?: HttpContext): Observable<CardDetails> {
    return this.announce(this.http.post<CardDetails>(this.url, input, { context, headers: onceHeaders(requestId) }));
  }

  update(id: string, input: CardInput, context?: HttpContext): Observable<CardDetails> {
    return this.announce(this.http.put<CardDetails>(`${this.url}/${id}`, input, { context }));
  }

  remove(id: string, context?: HttpContext): Observable<void> {
    return this.announce(this.http.delete<void>(`${this.url}/${id}`, { context }));
  }

  restore(id: string): Observable<CardDetails> {
    return this.announce(this.http.post<CardDetails>(`${this.url}/${id}/restore`, {}));
  }

  /** null = the app's own sum again. */
  setBillAmount(id: string, billId: string, bankAmount: number | null, context?: HttpContext): Observable<CardDetails> {
    return this.announce(this.http.put<CardDetails>(`${this.url}/${id}/bills/${billId}`, { bankAmount }, { context }));
  }

  addPayment(id: string, input: { amount: number; date: string }, requestId: string, context?: HttpContext): Observable<CardDetails> {
    return this.announce(this.http.post<CardDetails>(`${this.url}/${id}/payments`, input, { context, headers: onceHeaders(requestId) }));
  }

  updatePayment(id: string, paymentId: string, input: { amount: number; date: string }, context?: HttpContext): Observable<CardDetails> {
    return this.announce(this.http.put<CardDetails>(`${this.url}/${id}/payments/${paymentId}`, input, { context }));
  }

  deletePayment(id: string, paymentId: string, context?: HttpContext): Observable<CardDetails> {
    return this.announce(this.http.delete<CardDetails>(`${this.url}/${id}/payments/${paymentId}`, { context }));
  }

  restorePayment(id: string, paymentId: string): Observable<CardDetails> {
    return this.announce(this.http.post<CardDetails>(`${this.url}/${id}/payments/${paymentId}/restore`, {}));
  }

  private announce<T>(request: Observable<T>): Observable<T> {
    return request.pipe(tap(() => this.changes.next()));
  }
}
