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
/** R54 AC1: the Recent row holds at most this many. */
export const RECENT_TILES = 8;

/** One tile on screen. The same category can sit in Recent AND in the full list — `key` tells them apart. */
interface Tile {
  key: string;
  category: Category;
  notCounted: boolean;
}

/**
 * Category picker as a grid of tiles (v14.2, R54, design §25.7): a Recent row (my most used), then every category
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
  readonly recentIds = input<string[]>([]);
  readonly excludedId = input<string | null>(null);
  readonly picked = output<string>();
  readonly closed = output<void>();
  /** "Manage categories" was followed — the container should close (the link itself navigates). */
  readonly manage = output<void>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly query = signal('');
  protected readonly showSearch = computed(() => this.categories().length >= CATEGORY_SEARCH_FROM);

  private tile(c: Category, section: string): Tile {
    return { key: `${section}:${c.id}`, category: c, notCounted: c.id === this.excludedId() };
  }

  /** A–Z by name, the not-counted category last (R54 AC1). */
  private readonly sorted = computed(() => {
    const excluded = this.excludedId();
    return [...this.categories()].sort(
      (a, b) => Number(a.id === excluded) - Number(b.id === excluded) || a.name.localeCompare(b.name, 'en-IN'),
    );
  });

  protected readonly recent = computed<Tile[]>(() => {
    if (this.query().trim()) return []; // searching: one plain list
    const byId = new Map(this.categories().map((c) => [c.id, c]));
    return this.recentIds()
      .map((id) => byId.get(id))
      .filter((c): c is Category => !!c)
      .slice(0, RECENT_TILES)
      .map((c) => this.tile(c, 'recent'));
  });

  protected readonly all = computed<Tile[]>(() => {
    const q = this.query().trim().toLowerCase();
    return this.sorted()
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .map((c) => this.tile(c, 'all'));
  });

  /** Every tile in screen order — the arrow keys walk this list. */
  private readonly tiles = computed(() => [...this.recent(), ...this.all()]);

  /** The tile that holds the tab stop: the one the user moved to, else the chosen one, else the first. */
  private readonly moved = signal<string | null>(null);
  protected readonly activeKey = computed(() => {
    const tiles = this.tiles();
    const moved = this.moved();
    if (moved && tiles.some((t) => t.key === moved)) return moved;
    return tiles.find((t) => t.category.id === this.selectedId())?.key ?? tiles[0]?.key ?? null;
  });

  constructor() {
    // Start on the chosen tile (or the first) so the keyboard can go straight on (R54 AC2) — once, as soon as there
    // is a tile: the categories may still be loading when the picker opens.
    let started = false;
    effect(() => {
      const key = this.activeKey();
      if (started || !key) return;
      started = true;
      untracked(() => this.focusKey(key));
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
      this.focusKey(this.tiles()[0]?.key ?? null);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const tiles = this.tiles();
      if (tiles.length === 1) this.pick(tiles[0].category.id);
      else this.focusKey(tiles[0]?.key ?? null);
    }
  }

  protected pick(id: string): void {
    this.picked.emit(id);
  }

  protected tileKey(event: KeyboardEvent, key: string): void {
    const tiles = this.tiles();
    const index = tiles.findIndex((t) => t.key === key);
    if (index < 0) return;
    const columns = this.columns(event.target as HTMLElement);
    let next: number | null = null;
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
    if (next !== null && next >= 0 && next < tiles.length) this.focusKey(tiles[next].key);
  }

  /**
   * Up / down by one row. The Recent row and the full list are separate grids, so moving between them goes to
   * the same column in the next section (or its last / first tile when that row is shorter).
   */
  private vertical(index: number, columns: number, step: 1 | -1): number | null {
    const recent = this.recent().length;
    const inRecent = index < recent;
    const start = inRecent ? 0 : recent;
    const count = inRecent ? recent : this.all().length;
    const pos = index - start;
    const target = pos + step * columns;
    if (target >= 0 && target < count) return start + target;
    // ↓ into a shorter last row of the same section: its last tile.
    if (step === 1 && Math.floor(target / columns) <= Math.floor((count - 1) / columns)) return start + count - 1;
    if (step === 1 && inRecent && this.all().length) return recent + Math.min(pos % columns, this.all().length - 1);
    if (step === -1 && !inRecent && recent) {
      const lastRowStart = Math.floor((recent - 1) / columns) * columns;
      return Math.min(lastRowStart + (pos % columns), recent - 1);
    }
    return null;
  }

  /** Columns of the grid the tile sits in, read from the laid-out CSS grid (auto-fill decides). */
  private columns(tile: HTMLElement): number {
    const grid = tile.closest('.category-grid__tiles');
    if (!grid) return 1;
    return getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
  }

  private focusKey(key: string | null): void {
    if (!key) return;
    this.moved.set(key);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus(),
      { injector: this.injector },
    );
  }
}
