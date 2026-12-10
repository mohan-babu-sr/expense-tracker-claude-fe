import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';

export interface TabBarItem<T extends string = string> {
  value: T;
  label: string;
  icon: string;
}

/**
 * An underlined tab strip (R60, design §26): `<app-tab-bar idPrefix="settings" [tabs]="tabs" [selected]="tab()"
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
