import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { skipErrorSnackbar } from '../interceptors/http-context.tokens';
import { API_URL } from './api-url';

export type FeedbackKind = 'idea' | 'bug' | 'other';

export interface FeedbackMessage {
  kind: FeedbackKind;
  text: string;
  appVersion: string;
  device: string;
}

/**
 * v17.7 (R82 AC7, design §42.4): Settings › Help & about › Send feedback → POST /me/feedback (5 a day per person;
 * the server's message on the 6th). Errors are shown in the sheet, so no global snackbar.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private readonly http = inject(HttpClient);

  send(message: FeedbackMessage): Observable<{ id: string }> {
    return this.http.post<{ id: string }>(`${API_URL}/me/feedback`, message, { context: skipErrorSnackbar() });
  }
}
