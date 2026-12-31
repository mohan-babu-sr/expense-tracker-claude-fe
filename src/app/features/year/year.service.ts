import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/services/api-url';
import { AuthService } from '../../core/services/auth.service';
import { YearDetails, YearSavings } from './year.model';

/** /api/dashboard/year/… (v25.0, R121). */
@Injectable({ providedIn: 'root' })
export class YearService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/dashboard/year`;
  private readonly me = inject(AuthService).userMe;
  /** What the page showed last, so that Back from a month draws it at once and at the same place. Never the savings. */
  readonly last = linkedSignal<string, YearDetails | null>({
    source: computed(() => `${this.me()?.user.id}|${this.me()?.group?.id}`),
    computation: () => null,
  });

  details(year: string): Observable<YearDetails> {
    return this.http.get<YearDetails>(`${this.url}/details`, { params: { year } });
  }

  /** Only after Face ID or the PIN (R121 AC8). */
  savings(year: string): Observable<YearSavings> {
    return this.http.get<YearSavings>(`${this.url}/savings`, { params: { year } });
  }

  export(year: string): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.url}/export`, { params: { year }, responseType: 'blob', observe: 'response' });
  }
}
