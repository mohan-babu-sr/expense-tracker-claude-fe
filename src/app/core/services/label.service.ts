import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { ExpenseLabelsInput, ExpenseLabelsResult, Label, LabelInput, LabelSummary } from '../../shared/models';
import { onceHeaders } from '../../shared/utils/request-id';
import { quietContext } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';
import { AuthService } from './auth.service';

/** /api/labels (v22.0, R114, design §73.2). One list for the whole app: expenses carry only ids, the names are here. */
@Injectable({ providedIn: 'root' })
export class LabelService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/labels`;
  private readonly me = inject(AuthService).userMe;

  /** Another account or group: never show the previous one's labels. */
  private readonly owner = computed(() => `${this.me()?.user.id}|${this.me()?.group?.id}`);
  private readonly state = linkedSignal<string, Label[] | null>({ source: this.owner, computation: () => null });
  private loading = false;

  /** null = not loaded yet. */
  readonly loaded = this.state.asReadonly();
  readonly labels = computed(() => this.state() ?? []);
  private readonly byId = computed(() => new Map(this.labels().map((l) => [l.id, l])));

  /** The labels of these ids, without those deleted meanwhile. */
  of(ids: readonly string[] | undefined): Label[] {
    return (ids ?? []).flatMap((id) => this.byId().get(id) ?? []);
  }

  /** The trip a day lies in; of several the one that started last (AC4). */
  tripOn(date: string): Label | null {
    const running = this.labels().filter(({ trip }) => trip && trip.from <= date && date <= trip.to);
    return running.sort((a, b) => b.trip!.from.localeCompare(a.trip!.from))[0] ?? null;
  }

  /**
   * Loads the list if it isn't there, or when one of `ids` is unknown (somebody else just made that label). Quiet: the app works without
   * label names.
   */
  ensure(ids: readonly string[] = []): void {
    if (this.loading || (this.state() && ids.every((id) => this.byId().has(id)))) return;
    this.refresh().subscribe({ error: () => undefined });
  }

  refresh(context: HttpContext = quietContext()): Observable<Label[]> {
    const owner = this.owner();
    this.loading = true;
    return this.http.get<Label[]>(this.url, { context }).pipe(
      tap({
        next: (list) => owner === this.owner() && this.state.set(list),
        finalize: () => (this.loading = false),
      }),
    );
  }

  /** `requestId`: the same for every try, so a repeat makes no second one (R103). */
  create(input: LabelInput, requestId: string, context?: HttpContext): Observable<Label> {
    return this.http.post<Label>(this.url, input, { context, headers: onceHeaders(requestId) }).pipe(tap((l) => this.put(l)));
  }

  update(id: string, input: LabelInput, context?: HttpContext): Observable<Label> {
    return this.http.put<Label>(`${this.url}/${id}`, input, { context }).pipe(tap((l) => this.put(l)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`).pipe(tap(() => this.state.update((list) => list?.filter((l) => l.id !== id) ?? null)));
  }

  restore(id: string): Observable<Label> {
    return this.http.post<Label>(`${this.url}/${id}/restore`, {}).pipe(tap((l) => this.put(l)));
  }

  summary(id: string, context?: HttpContext): Observable<LabelSummary> {
    return this.http.get<LabelSummary>(`${this.url}/${id}/summary`, { context });
  }

  /** Labels on any expense of the group, also somebody else's (AC16). */
  onExpenses(input: ExpenseLabelsInput, context?: HttpContext): Observable<ExpenseLabelsResult> {
    return this.http.post<ExpenseLabelsResult>(`${API_URL}/expenses/labels`, input, { context });
  }

  /** In the list, A to Z like the server's. */
  private put(label: Label): void {
    this.state.update((list) =>
      list ? [...list.filter((l) => l.id !== label.id), label].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())) : list,
    );
  }
}
