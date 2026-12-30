import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { Category } from '../../models';

/** R54 AC1: the search box appears only when the list is long enough to need it. */
export const CATEGORY_SEARCH_FROM = 13;

interface Tile {
  category: Category;
  notCounted: boolean;
}

/**
 * Category picker as a grid of tiles (v14.2, R54, design §25.7): every category
 * A–Z with the not-counted one (R42) last, a search box when there are more than 12, Manage categories at the end.
 *
 * Shown inside a bottom sheet (phone / tablet) or a panel under the field (laptop) — CategoryPickerService decides;
 * this component only draws the tiles and handles the keys (arrows move, Enter / Space picks, Home / End).
 * One roving tab stop: Tab enters the grid on the chosen tile, the arrows do the rest.
 */
@Component({
  selector: 'app-category-grid',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-grid.html',
  styleUrl: './category-grid.scss',
})
export class CategoryGrid {
  readonly categories = input<Category[]>([]);
  readonly selectedId = input<string | null>(null);
  readonly excludedId = input<string | null>(null);
  readonly picked = output<string>();
  readonly closed = output<void>();
  /** "Manage categories" was followed — the container should close (the link itself navigates). */
  readonly manage = output<void>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly query = signal('');
  protected readonly showSearch = computed(() => this.categories().length >= CATEGORY_SEARCH_FROM);

  /** A–Z by name, the not-counted category last (R54 AC1). */
  private readonly sorted = computed(() => {
    const excluded = this.excludedId();
    return [...this.categories()].sort(
      (a, b) => Number(a.id === excluded) - Number(b.id === excluded) || a.name.localeCompare(b.name, 'en-IN'),
    );
  });

  /** Every tile in screen order — the arrow keys walk this list. */
  protected readonly tiles = computed<Tile[]>(() => {
    const q = this.query().trim().toLowerCase();
    return this.sorted()
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => ({ category: c, notCounted: c.id === this.excludedId() }));
  });

  /** The tile that holds the tab stop: the one the user moved to, else the chosen one, else the first. */
  private readonly moved = signal<string | null>(null);
  protected readonly activeId = computed(() => {
    const tiles = this.tiles();
    const moved = this.moved();
    if (moved && tiles.some((t) => t.category.id === moved)) return moved;
    return (tiles.find((t) => t.category.id === this.selectedId()) ?? tiles[0])?.category.id ?? null;
  });

  constructor() {
    // Start on the chosen tile (or the first) so the keyboard can go straight on (R54 AC2) — once, as soon as there
    // is a tile: the categories may still be loading when the picker opens.
    let started = false;
    effect(() => {
      const id = this.activeId();
      if (started || !id) return;
      started = true;
      untracked(() => this.focusId(id));
    });
  }

  protected search(value: string): void {
    this.query.set(value);
    this.moved.set(null);
  }

  /** Search box: ↓ / Enter goes into the grid (Enter on a single match picks it). */
  protected searchKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.focusId(this.tiles()[0]?.category.id ?? null);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const tiles = this.tiles();
      if (tiles.length === 1) this.pick(tiles[0].category.id);
      else this.focusId(tiles[0]?.category.id ?? null);
    }
  }

  protected pick(id: string): void {
    this.picked.emit(id);
  }

  protected tileKey(event: KeyboardEvent, id: string): void {
    const tiles = this.tiles();
    const index = tiles.findIndex((t) => t.category.id === id);
    if (index < 0) return;
    const columns = this.columns(event.target as HTMLElement);
    let next: number | null;
    switch (event.key) {
      case 'ArrowRight':
        next = index + 1;
        break;
      case 'ArrowLeft':
        next = index - 1;
        break;
      case 'ArrowDown':
        next = this.vertical(index, columns, 1);
        break;
      case 'ArrowUp':
        next = this.vertical(index, columns, -1);
        if (next === null && this.showSearch()) {
          event.preventDefault();
          this.host.nativeElement.querySelector<HTMLInputElement>('.category-grid__search input')?.focus();
          return;
        }
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tiles.length - 1;
        break;
      case 'Escape':
        event.preventDefault();
        this.closed.emit();
        return;
      default:
        return;
    }
    event.preventDefault();
    if (next !== null && next >= 0 && next < tiles.length) this.focusId(tiles[next].category.id);
  }

  /** Up / down by one row; ↓ into a shorter last row: its last tile. */
  private vertical(index: number, columns: number, step: 1 | -1): number | null {
    const last = this.tiles().length - 1;
    const target = index + step * columns;
    if (target >= 0 && target <= last) return target;
    return step === 1 && Math.floor(target / columns) <= Math.floor(last / columns) ? last : null;
  }

  /** Columns of the grid the tile sits in, read from the laid-out CSS grid (auto-fill decides). */
  private columns(tile: HTMLElement): number {
    const grid = tile.closest('.category-grid__tiles');
    if (!grid) return 1;
    return getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
  }

  private focusId(id: string | null): void {
    if (!id) return;
    this.moved.set(id);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus(),
      { injector: this.injector },
    );
  }
}
