import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, inject, input, output } from '@angular/core';

export interface TabBarItem<T extends string = string> {
  value: T;
  label: string;
  /** Optional — the segmented Trends tabs have none. */
  icon?: string;
}

/**
 * v17.0 (DESIGN.md §6.4): a segmented tab track — card-muted pill, the chosen tab a raised card "thumb".
 * Was an underlined tab strip (R60, design §26): `<app-tab-bar idPrefix="settings" [tabs]="tabs" [selected]="tab()"
 * (selectedChange)="select($event)" />` — the page renders the panel itself, with `id="<prefix>-panel"`,
 * `role="tabpanel"` and `aria-labelledby="<prefix>-tab-<value>"`.
 * Plain buttons rather than mat-tab-group: no extra Material module, and the panel stays in the page's template.
 * WAI-ARIA tabs pattern: one tab in the Tab order (roving tabindex), ← → Home End move and select ("automatic
 * activation" — the panels are cheap to show).
 */
@Component({
  selector: 'app-tab-bar',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tab-bar.html',
  styleUrl: './tab-bar.scss',
})
export class TabBar {
  readonly tabs = input.required<readonly TabBarItem[]>();
  readonly selected = input.required<string>();
  readonly idPrefix = input.required<string>();
  /** Accessible name of the strip, e.g. "Settings sections". */
  readonly label = input('Sections');
  readonly selectedChange = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // R62: the chosen tab is always in sight — on a phone the strip scrolls sideways, and a page opened on a later tab
    // (?tab=security) showed the first two tabs only. The tabs settle after the first paint (the tab list can change,
    // fonts change their widths), so the current tabs are watched and the chosen one revealed again on any change.
    const observer = new ResizeObserver(() => this.reveal(this.selected()));
    this.destroyRef.onDestroy(() => observer.disconnect());
    afterRenderEffect(() => {
      this.tabs(); // re-run when the list changes (new tab buttons to watch)
      observer.disconnect();
      this.host.nativeElement.querySelectorAll('[role="tab"]').forEach((el) => observer.observe(el));
      this.reveal(this.selected());
    });
  }

  /** Scrolls the strip itself (never the page) so the tab sits in the middle, if it's not fully in sight. */
  private reveal(value: string): void {
    const strip = this.host.nativeElement.querySelector<HTMLElement>('[role="tablist"]');
    const tab = strip?.querySelector<HTMLElement>(`#${CSS.escape(this.idPrefix() + '-tab-' + value)}`);
    if (!strip || !tab) return;
    // Offsets inside the strip (it is the tabs' offsetParent), not screen rects: a page's slide-in animation moves
    // the rects while the tab is measured.
    const start = tab.offsetLeft;
    const end = start + tab.offsetWidth;
    if (start >= strip.scrollLeft && end <= strip.scrollLeft + strip.clientWidth) return;
    strip.scrollLeft = start - (strip.clientWidth - tab.offsetWidth) / 2;
  }

  protected onKeydown(event: KeyboardEvent, index: number): void {
    const count = this.tabs().length;
    const next =
      event.key === 'ArrowRight' ? (index + 1) % count
      : event.key === 'ArrowLeft' ? (index - 1 + count) % count
      : event.key === 'Home' ? 0
      : event.key === 'End' ? count - 1
      : -1;
    if (next < 0) return;
    event.preventDefault();
    this.selectedChange.emit(this.tabs()[next].value);
    const buttons = this.host.nativeElement.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons[next]?.focus();
    buttons[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
