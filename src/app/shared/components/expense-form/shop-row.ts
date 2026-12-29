import { Component, DestroyRef, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, of, startWith, switchMap } from 'rxjs';
import { ExpenseService } from '../../../core/services/expense.service';
import { Category, ShopSuggestion } from '../../models';

let nextId = 0;

/**
 * The shop, typed in its row (v23.0, R115 AC4, AC8, design §74.4). Shops used before show under it with their
 * category; choosing one hands both back. A combobox: the focus stays in the field, ↓ ↑ mark a suggestion.
 */
@Component({
  selector: 'app-shop-row',
  standalone: false,
  templateUrl: './shop-row.html',
  styleUrl: './shop-row.scss',
  host: { '[class.shop-row--open]': 'open() && !phone() && !!shown().length', '[class.shop-row--typing]': 'open()' },
})
export class ShopRow implements OnInit {
  readonly control = input.required<FormControl<string | null>>();
  readonly categories = input<Category[]>([]);
  readonly error = input('');
  readonly open = input(false);
  readonly phone = input(false);
  /** The field got the focus. */
  readonly opened = output<void>();
  /** Done with it: a suggestion chosen, Enter, or the focus went elsewhere. */
  readonly closed = output<void>();
  readonly picked = output<ShopSuggestion>();

  private readonly service = inject(ExpenseService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  protected readonly listId = `shop-list-${nextId++}`;
  private readonly found = signal<ShopSuggestion[]>([]);
  private readonly typed = signal('');
  protected readonly marked = signal(-1);

  /**
   * Only what begins with the text of this moment: the answer for an earlier text must never be there to be taken by
   * mistake. Without the one that is already written in full.
   */
  protected readonly shown = computed(() => {
    const text = this.typed().trim();
    const byId = new Map(this.categories().map((c) => [c.id, c]));
    return this.found()
      .filter((s) => s.name !== text && s.name.toLowerCase().startsWith(text.toLowerCase()))
      .slice(0, this.phone() ? 4 : 5)
      .map((s) => ({ shop: s, category: byId.get(s.categoryId) }));
  });
  /** The typed beginning is coloured. */
  protected readonly start = computed(() => this.typed().trim().length);

  ngOnInit(): void {
    const control = this.control();
    this.typed.set(control.value ?? '');
    control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((text) => {
      this.typed.set(text ?? '');
      this.marked.set(-1);
    });
    control.valueChanges
      .pipe(
        debounceTime(300),
        startWith(control.value),
        distinctUntilChanged(),
        switchMap((q) => this.service.shops((q ?? '').trim()).pipe(catchError(() => of([])))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((found) => {
        this.found.set(found);
        this.marked.set(-1);
      });
  }

  protected pick(s: ShopSuggestion): void {
    this.picked.emit(s);
    this.field().nativeElement.blur();
  }

  protected key(event: KeyboardEvent): void {
    const n = this.shown().length;
    if (event.key === 'Enter') {
      event.preventDefault(); // never saves (design §74.5)
      const marked = this.shown()[this.marked()];
      if (marked) this.pick(marked.shop);
      else if (this.phone()) this.field().nativeElement.blur();
      else this.closed.emit();
    } else if (n && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      if (!this.open()) this.opened.emit();
      this.marked.update((i) => (event.key === 'ArrowDown' ? (i + 1) % n : (i <= 0 ? n : i) - 1));
    }
  }

  /**
   * Leaving by a click: the list goes only after that click, else the rows would move under the finger and it would
   * hit another one. Leaving with Tab: at once.
   */
  private pointerDown = false;
  protected left(): void {
    if (!this.pointerDown) this.closed.emit();
  }
  constructor() {
    const down = () => (this.pointerDown = true);
    const up = () =>
      setTimeout(() => {
        this.pointerDown = false;
        if (this.open() && document.activeElement !== this.field().nativeElement) this.closed.emit();
      });
    const options = { capture: true };
    document.addEventListener('pointerdown', down, options);
    document.addEventListener('pointerup', up, options);
    document.addEventListener('pointercancel', up, options);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('pointerdown', down, options);
      document.removeEventListener('pointerup', up, options);
      document.removeEventListener('pointercancel', up, options);
    });
  }
}
