import { Injectable } from '@angular/core';
import { RowValue } from './add-several-rows';
import { readJson, removeKey, writeJson } from '../../../shared/utils/storage';

const KEY = 'expense-tracker.add-several.';

/**
 * Add several's draft (R55 AC8, design §25.8): the rows stay on THIS device until they're saved or discarded —
 * closing the tab or the phone killing the app loses nothing. One draft per member (key per user id), raw rows only.
 */
@Injectable({ providedIn: 'root' })
export class AddSeveralDraftService {
  load(userId: string): RowValue[] | null {
    const rows = readJson(KEY + userId);
    return Array.isArray(rows) && rows.length ? (rows as RowValue[]) : null;
  }

  save(userId: string, rows: RowValue[]): void {
    writeJson(KEY + userId, rows); // not saved (full, blocked): the page still works
  }

  clear(userId: string): void {
    removeKey(KEY + userId);
  }
}
