import { ChangeDetectionStrategy, Component, OnDestroy, output } from '@angular/core';
import { haptic } from '../../utils/motion';

/** What a pad key sends: a digit, ".", an operator, "back" (⌫) or "clear" (long press on ⌫). */
export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '+' | '−' | '×' | '÷' | 'back' | 'clear';

interface Key {
  key: PadKey;
  label: string;
  /** Spoken name (R53 AC5): "plus", "delete" — not "−" read as "minus sign" or nothing at all. */
  name: string;
  op?: boolean;
}

/** Pad order, row by row: a calculator's layout (7 8 9 on top), operators down the right. */
const KEYS: Key[] = [
  { key: '7', label: '7', name: '7' },
  { key: '8', label: '8', name: '8' },
  { key: '9', label: '9', name: '9' },
  { key: '÷', label: '÷', name: 'divided by', op: true },
  { key: '4', label: '4', name: '4' },
  { key: '5', label: '5', name: '5' },
  { key: '6', label: '6', name: '6' },
  { key: '×', label: '×', name: 'times', op: true },
  { key: '1', label: '1', name: '1' },
  { key: '2', label: '2', name: '2' },
  { key: '3', label: '3', name: '3' },
  { key: '−', label: '−', name: 'minus', op: true },
  { key: '.', label: '.', name: 'point' },
  { key: '0', label: '0', name: '0' },
  { key: 'back', label: '', name: 'delete' },
  { key: '+', label: '+', name: 'plus', op: true },
];

/** Hold ⌫ this long to clear everything (R53 AC2). */
const LONG_PRESS_MS = 500;

/**
 * Quick Add's own number pad (v14.2, R53, design §25.7): 0–9, ".", ⌫ and + − × ÷. It only reports keys — the
 * amount text and its rules live in amount-expression.ts. Hold ⌫ to clear.
 */
@Component({
  selector: 'app-amount-pad',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './amount-pad.html',
  styleUrl: './amount-pad.scss',
})
export class AmountPad implements OnDestroy {
  readonly pressed = output<PadKey>();
  protected readonly keys = KEYS;

  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** The long press already cleared — the click that follows must not delete one more character. */
  private cleared = false;

  protected press(key: PadKey): void {
    if (key === 'back' && this.cleared) {
      this.cleared = false;
      return;
    }
    haptic(10); // R73 AC5: a light tap per key (here, inside the click — iOS needs the user's gesture)
    this.pressed.emit(key);
  }

  protected holdStart(key: PadKey): void {
    if (key !== 'back') return;
    this.cancelHold();
    this.cleared = false;
    this.holdTimer = setTimeout(() => {
      this.holdTimer = null;
      this.cleared = true;
      this.pressed.emit('clear');
    }, LONG_PRESS_MS);
  }

  protected cancelHold(): void {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
  }

  ngOnDestroy(): void {
    this.cancelHold();
  }
}
