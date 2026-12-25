import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ChangeArea, ChangePage } from '../../shared/models';
import { API_URL } from './api-url';

/** /api/changes (v19.6, R104 AC8): who changed what in the group. Only to read. */
@Injectable({ providedIn: 'root' })
export class ChangeService {
  private readonly http = inject(HttpClient);

  /** `before` = the last page's `next`. */
  list(area: ChangeArea | null, before?: string): Observable<ChangePage> {
    return this.http.get<ChangePage>(`${API_URL}/changes`, { params: { ...(area && { area }), ...(before && { before }) } });
  }
}
