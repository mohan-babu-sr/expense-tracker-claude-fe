import { Injectable, computed, signal } from '@angular/core';
import { DEFAULT_ORDER, resolveHidden, resolveOrder } from './dashboard-cards';
import { readJson, removeKey, writeJson } from '../../shared/utils/storage';

/** localStorage key — this device's dashboard arrangement (R51 AC3). */
const STORAGE_KEY = 'expense-tracker.dashboard';

interface StoredLayout {
  order: string[];
  hidden: string[];
}

function read(): StoredLayout | null {
  const raw = readJson(STORAGE_KEY) as Partial<StoredLayout> | null;
  if (!raw || !Array.isArray(raw.order) || !Array.isArray(raw.hidden)) return null; // → the default layout
  const hidden = resolveHidden(raw.hidden.filter((x) => typeof x === 'string')); // v17.0: old chart ids → Trends
  return { order: raw.order.filter((x) => typeof x === 'string'), hidden };
}

/**
 * v14.1 (R51, design §25.6): which dashboard cards show, in what order — saved on THIS device only, so a phone and
 * a laptop can differ. `providedIn: 'root'` (not the lazy module) so the Customise bottom sheet, which is created
 * by MatBottomSheet's root injector, sees the same instance as the page.
 */
@Injectable({ providedIn: 'root' })
export class DashboardLayoutService {
  private readonly stored = signal<StoredLayout | null>(read());

  /** Every registry card, in the user's order (new cards at their default place). */
  readonly order = computed(() => resolveOrder(this.stored()?.order));
  readonly hidden = computed(() => new Set(this.stored()?.hidden ?? []));
  /** Order without the hidden ones. */
  readonly shown = computed(() => this.order().filter((id) => !this.hidden().has(id)));
  readonly isDefault = computed(() => {
    const s = this.stored();
    return !s || (s.hidden.length === 0 && this.order().join() === DEFAULT_ORDER.join());
  });

  setShown(id: string, shown: boolean): void {
    const hidden = new Set(this.hidden());
    if (shown) hidden.delete(id);
    else hidden.add(id);
    this.save(this.order(), [...hidden]);
  }

  /** Move up (-1) / down (+1); nothing at the ends. */
  move(id: string, delta: -1 | 1): void {
    this.moveTo(this.order().indexOf(id), this.order().indexOf(id) + delta);
  }

  /** From one index to another (drag and drop). */
  moveTo(from: number, to: number): void {
    const order = [...this.order()];
    if (from < 0 || from >= order.length || to < 0 || to >= order.length || from === to) return;
    const [id] = order.splice(from, 1);
    order.splice(to, 0, id);
    this.save(order, [...this.hidden()]);
  }

  /** R51 AC2: standard order, every card shown. */
  reset(): void {
    this.stored.set(null);
    removeKey(STORAGE_KEY);
  }

  private save(order: string[], hidden: string[]): void {
    const value = { order, hidden };
    this.stored.set(value);
    writeJson(STORAGE_KEY, value);
  }
}
