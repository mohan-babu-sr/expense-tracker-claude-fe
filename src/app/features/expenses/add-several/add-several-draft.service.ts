import { Injectable } from '@angular/core';
import { RowValue } from './add-several-rows';

const KEY = 'expense-tracker.add-several.';

/**
 * Add several's draft (R55 AC8, design §25.8): the rows stay on THIS device until they're saved or discarded —
 * closing the tab or the phone killing the app loses nothing. One draft per member (key per user id), raw rows only.
 */
@Injectable({ providedIn: 'root' })
export class AddSeveralDraftService {
  load(userId: string): RowValue[] | null {
    try {
      const raw = localStorage.getItem(KEY + userId);
      const rows = raw ? (JSON.parse(raw) as RowValue[]) : null;
      return Array.isArray(rows) && rows.length ? rows : null;
    } catch {
      return null; // storage off, or a broken draft: start fresh
    }
  }

  save(userId: string, rows: RowValue[]): void {
    try {
      localStorage.setItem(KEY + userId, JSON.stringify(rows));
    } catch {
      // Storage full / private mode: the page still works, the draft just isn't kept.
    }
  }

  clear(userId: string): void {
    try {
      localStorage.removeItem(KEY + userId);
    } catch {
      // ignore
    }
  }
}
