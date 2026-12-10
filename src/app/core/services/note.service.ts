import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { MonthNote, NoteScope } from '../../shared/models';
import { SKIP_ERROR_SNACKBAR, SKIP_LOADING } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';

/**
 * /api/plan/notes — month notes (R44, design §22.2, §22.5).
 * Saves are QUIET (no progress bar, no error snackbar): autosave runs every few seconds while typing, and the
 * Notes tab's own status line reports "Saving… / Saved / Not saved".
 */
@Injectable({ providedIn: 'root' })
export class NoteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/plan/notes`;

  get(month: string, scope: NoteScope, quiet = false): Observable<MonthNote> {
    const context = quiet ? new HttpContext().set(SKIP_LOADING, true).set(SKIP_ERROR_SNACKBAR, true) : undefined;
    return this.http.get<MonthNote>(`${this.url}/${month}`, { params: { scope }, context });
  }

  /** 409 NOTE_CONFLICT when someone else saved since `baseVersion` (body carries their note). */
  save(month: string, scope: NoteScope, html: string, baseVersion: number): Observable<MonthNote> {
    const context = new HttpContext().set(SKIP_LOADING, true).set(SKIP_ERROR_SNACKBAR, true);
    return this.http.put<MonthNote>(`${this.url}/${month}`, { html, baseVersion }, { params: { scope }, context });
  }
}
