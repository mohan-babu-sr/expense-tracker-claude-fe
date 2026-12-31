import { Component, ElementRef, computed, effect, input, output, signal, untracked, viewChild } from '@angular/core';

/** Hue 0–359, strength and brightness 0–1. */
function toHsv(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const hue = !range ? 0 : max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return [Math.round(hue * 60) % 360, max ? range / max : 0, max];
}

function toHex(hue: number, strength: number, light: number): string {
  const part = (n: number) => {
    const k = (n + hue / 60) % 6;
    const value = light - light * strength * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(255 * value).toString(16).padStart(2, '0');
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}

const inside = (n: number) => Math.max(0, Math.min(1, n));
const STEP = 0.05;

/**
 * Any colour for a card (v26.2, R128 AC1, design §83.7): a field for strength and brightness, a bar for the colour. Built in, because the
 * browser's own picker looks and works differently on every device. The field is a slider in two directions, so the arrow keys work too.
 */
@Component({
  selector: 'app-own-colour',
  standalone: false,
  templateUrl: './own-colour.html',
  styleUrl: './own-colour.scss',
})
export class OwnColour {
  /** `#rrggbb`. */
  readonly value = input.required<string>();
  readonly picked = output<string>();

  protected readonly hue = signal(0);
  protected readonly strength = signal(1);
  protected readonly light = signal(1);
  protected readonly hex = computed(() => toHex(this.hue(), this.strength(), this.light()));
  protected readonly percent = (n: number) => Math.round(n * 100);
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');

  constructor() {
    // Only a colour from outside: grey and black have no hue, so reading back what was just picked would move the bar.
    effect(() => {
      const value = this.value();
      untracked(() => {
        if (value === this.hex()) return;
        const [hue, strength, light] = toHsv(value);
        this.hue.set(hue);
        this.strength.set(strength);
        this.light.set(light);
      });
    });
  }

  protected setHue(event: Event): void {
    this.hue.set(+(event.target as HTMLInputElement).value);
    this.picked.emit(this.hex());
  }

  protected press(event: PointerEvent): void {
    if (event.button) return;
    this.field().nativeElement.setPointerCapture(event.pointerId);
    this.point(event);
  }

  protected point(event: PointerEvent): void {
    const el = this.field().nativeElement;
    if (!el.hasPointerCapture(event.pointerId)) return;
    const box = el.getBoundingClientRect();
    this.move((event.clientX - box.left) / box.width, 1 - (event.clientY - box.top) / box.height);
  }

  protected key(event: KeyboardEvent): void {
    const [x, y] = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] }[event.key] ?? [0, 0];
    if (!x && !y) return;
    event.preventDefault();
    this.move(this.strength() + x, this.light() + y);
  }

  private move(strength: number, light: number): void {
    this.strength.set(inside(strength));
    this.light.set(inside(light));
    this.picked.emit(this.hex());
  }
}
