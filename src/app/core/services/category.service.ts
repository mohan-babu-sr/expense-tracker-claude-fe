import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of } from 'rxjs';
import { Category, CategoryInput } from '../../shared/models';
import { API_URL } from './api-url';

/** /api/categories (R5). */
@Injectable({ providedIn: 'root' })
export class CategoryService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/categories`;

  /** All categories (A–Z, "Other" last), each with `expenseCount`. */
  getAll(): Observable<Category[]> {
    return this.http.get<Category[]>(this.url);
  }

  /**
   * For pickers and filters: could not load → none, never an error (v20.0; `toSignal` would throw it again on every redraw of the
   * form). The error message is still shown by the interceptor.
   */
  getChoices(): Observable<Category[]> {
    return this.getAll().pipe(catchError(() => of([])));
  }

  /** `context`: e.g. skipErrorSnackbar() when the form shows the 409 "name exists" error inline. */
  create(input: CategoryInput, context?: HttpContext): Observable<Category> {
    return this.http.post<Category>(this.url, input, { context });
  }

  update(id: string, input: CategoryInput, context?: HttpContext): Observable<Category> {
    return this.http.put<Category>(`${this.url}/${id}`, input, { context });
  }

  /**
   * 409 when the category is used by expenses or is "Other". `moveTo` (owner only, v18.2 R89 AC12): its expenses and
   * upcoming payments go to that category first.
   */
  delete(id: string, moveTo?: string, context?: HttpContext): Observable<void> {
    const params = moveTo ? new HttpParams().set('moveTo', moveTo) : undefined;
    return this.http.delete<void>(`${this.url}/${id}`, { params, context });
  }
}
