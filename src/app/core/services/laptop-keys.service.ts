import { Injectable, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { routeFlag } from '../layout/route-flag';
import { AuthService } from './auth.service';
import { LayoutService } from './layout.service';
import { SettingsService } from './settings.service';

const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"], [role="listbox"], [role="menu"]';
const WINDOW = '.cdk-overlay-backdrop, mat-dialog-container, .mat-mdc-menu-panel, .mat-mdc-select-panel, .mat-mdc-autocomplete-panel, .mat-datepicker-content';
const SEARCH = 'app-expenses-page input[type="search"]';

/** N, / and ? on the laptop (v24.1, R120 AC17, design §79.7). What they open is loaded when it is asked for. */
@Injectable({ providedIn: 'root' })
export class LaptopKeys {
  private readonly auth = inject(AuthService);
  private readonly layout = inject(LayoutService);
  private readonly settings = inject(SettingsService).settings;
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly busy = signal(false);

  /** Is there a keyboard to use them with (the side menu), and am I a member? */
  readonly possible = computed(() => this.layout.navMode() === 'side' && this.auth.userMe()?.status === 'active' && !!this.auth.userMe()?.group);
  readonly on = computed(() => this.possible() && this.settings().shortcuts);

  constructor() {
    document.addEventListener('keydown', (e) => this.onKey(e));
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.on() || e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.isComposing || e.defaultPrevented) return;
    const what = e.key === '/' ? () => this.search() : e.key === '?' ? () => this.show() : e.key.toLowerCase() === 'n' ? () => this.add() : null;
    if (!what || this.busy() || (e.target as Element).closest?.(TYPING) || document.querySelector(WINDOW)) return;
    const page = this.router.routerState.snapshot.root;
    if (routeFlag(page, 'focus') || routeFlag(page, 'bare')) return;
    e.preventDefault(); // the letter is not typed into what opens
    this.busy.set(true);
    void what().finally(() => this.busy.set(false));
  }

  private async add(): Promise<void> {
    const { openAddExpense } = await import('../../shared/components/expense-form-dialog/open-add-expense');
    openAddExpense(this.injector).subscribe();
  }

  private async search(): Promise<void> {
    if (!document.querySelector(SEARCH)) await this.router.navigate(['/expenses']);
    await new Promise<void>((drawn) => afterNextRender(() => drawn(), { injector: this.injector }));
    const field = document.querySelector<HTMLInputElement>(SEARCH);
    field?.focus();
    field?.select();
  }

  /** The small window with the keys and their switch. */
  async show(): Promise<void> {
    const { openShortcuts } = await import('../../features/shortcuts/open-shortcuts');
    openShortcuts(this.injector);
  }
}
