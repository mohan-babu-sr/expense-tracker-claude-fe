import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';

/** One choice: an icon (with a category's colour) or a member's initials, and a word. */
export interface ChoiceTile {
  id: string;
  /** A "\n" breaks the line there. */
  label: string;
  icon?: string;
  /** Instead of the icon: "3" for every 3 months. */
  mark?: string;
  color?: string;
  /** A member: the avatar instead of the icon. */
  userId?: string;
  userName?: string;
  /** Small second line ("Tue 29 Dec"). */
  sub?: string;
  /** Shown, but can't be chosen; `sub` says why. */
  off?: boolean;
}

/** From this many choices on there is a search field (as in the category grid, R54). */
const SEARCH_FROM = 13;

/**
 * Tiles to choose one from (v23.0, R115, design §74.2): category, Paid by, payment, the usual days. The expense form
 * shows the same tiles in the phone's sheets and inside its rows on tablet / laptop.
 * A listbox: the arrows only move, Enter / Space / a tap chooses — choosing closes the place the tiles are in.
 */
@Component({
  selector: 'app-choice-tiles',
  standalone: false,
  templateUrl: './choice-tiles.html',
  styleUrl: './choice-tiles.scss',
  host: { '[style.--columns]': 'columns()' },
})
export class ChoiceTiles {
  readonly tiles = input.required<ChoiceTile[]>();
  readonly selectedId = input<string | null | undefined>(null);
  /** Name of the list for screen readers. */
  readonly label = input.required<string>();
  readonly columns = input(3);
  readonly picked = output<string>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  protected readonly query = signal('');
  protected readonly showSearch = computed(() => this.tiles().length >= SEARCH_FROM);
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.tiles().filter((t) => t.label.toLowerCase().includes(q)) : this.tiles();
  });

  /** The tab stop: the tile moved to, else the chosen one, else the first. */
  private readonly moved = signal<string | null>(null);
  protected readonly activeId = computed(() => {
    const shown = this.shown();
    const has = (id: string | null | undefined) => !!id && shown.some((t) => t.id === id);
    return has(this.moved()) ? this.moved() : has(this.selectedId()) ? this.selectedId() : (shown[0]?.id ?? null);
  });

  protected search(text: string): void {
    this.query.set(text);
    this.moved.set(null);
  }

  /** ↓ goes to the tiles; Enter takes a single match. */
  protected searchKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
    event.preventDefault();
    const shown = this.shown();
    if (event.key === 'Enter' && shown.length === 1) this.picked.emit(shown[0].id);
    else if (shown.length) this.focus(shown[0].id);
  }

  protected key(event: KeyboardEvent, index: number): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.pick(this.shown()[index]);
      return;
    }
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: this.columns(), ArrowUp: -this.columns() };
    const last = this.shown().length - 1;
    let next: number;
    if (event.key in steps) next = index + steps[event.key];
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;
    event.preventDefault();
    if (next < 0 && event.key === 'ArrowUp' && this.showSearch()) {
      this.host.nativeElement.querySelector('input')?.focus();
    } else if (next >= 0 && next <= last) this.focus(this.shown()[next].id);
  }

  protected pick(tile: ChoiceTile): void {
    if (!tile.off) this.picked.emit(tile.id);
  }

  private focus(id: string): void {
    this.moved.set(id);
    this.host.nativeElement.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.focus();
  }

  /** A place to break a long word with a hyphen ("Entertain-ment"): browsers without a dictionary cut anywhere. */
  protected breakable(label: string): string {
    return label.replace(/\p{L}{11,}/gu, (w) => `${w.slice(0, -4)}\u00AD${w.slice(-4)}`);
  }
}
