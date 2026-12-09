import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * "Not counted" marker (R42 AC5, AC7 — design §21.4–21.5): icon + text, so colour is never the only cue (NFR5).
 * Used on muted expense rows, the category list and the category picker. `compact` = icon only (with a
 * visually-hidden label) for very tight spots.
 */
@Component({
  selector: 'app-not-counted-chip',
  standalone: false,
  // v13.5 (ARCH-PROJECT-004, design §24.6): reads only inputs + signals → checked only when they change
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './not-counted-chip.html',
  styleUrl: './not-counted-chip.scss',
  host: { '[class.not-counted-chip--compact]': 'compact()' },
})
export class NotCountedChip {
  readonly compact = input(false);
}
