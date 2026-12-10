import { DestroyRef, Directive, ElementRef, Renderer2, effect, inject, input, untracked } from '@angular/core';
import { BalancePipe } from '../pipes/balance.pipe';
import { InrCurrencyPipe } from '../pipes/inr-currency.pipe';
import { prefersReducedMotion } from '../utils/motion';
import { amountsHidden } from '../utils/privacy';

/** How the number is written — the same pipes the templates use, so the final text is identical. */
export type CountUpFormat = 'inr' | 'inr0' | 'int' | 'balance';

const DURATION_MS = 600;
const inr = new InrCurrencyPipe();
const balance = new BalancePipe();

/** Whole rupees → no paise (R40). Decided from the TARGET, so the text doesn't flicker ".00" while counting. */
function hasPaise(value: number): boolean {
  return Math.round(value * 100) % 100 !== 0;
}

function format(value: number, kind: CountUpFormat, paise: boolean): string {
  switch (kind) {
    case 'inr':
      return inr.transform(value, paise);
    case 'inr0':
      return inr.transform(value, false);
    case 'balance':
      return balance.transform(value);
    default:
      return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value);
  }
}

/**
 * Counts a number up to its value (R38 AC1, design §19.7): `<span [appCountUp]="d.totalSpent"></span>`.
 * From 0 the first time, from the previous value after a change (e.g. another month); ease-out, ≤ 600 ms.
 * Reduce motion → the final text at once (R38 AC6). The host's text is written by the directive — leave it empty.
 * While counting, `aria-busy` tells screen readers the text is updating, so they read the final value.
 */
@Directive({
  selector: '[appCountUp]',
  standalone: false,
})
export class CountUpDirective {
  readonly appCountUp = input.required<number>();
  readonly countFormat = input<CountUpFormat>('inr');
  /** Big totals (R40 AC2): write ".50" in its own `.money__paise` span (smaller, lighter — styles.scss). */
  readonly splitPaise = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);
  private shown: number | null = null;
  private frame = 0;

  constructor() {
    effect(() => {
      const to = this.appCountUp();
      const kind = this.countFormat();
      this.splitPaise();
      const hidden = amountsHidden(); // R48: rewrite the text when privacy mode flips
      untracked(() => this.run(to, kind, hidden));
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private run(to: number, kind: CountUpFormat, hidden: boolean): void {
    cancelAnimationFrame(this.frame);
    const from = this.shown ?? 0;
    const paise = hasPaise(to);
    const finish = () => {
      this.shown = to;
      this.write(format(to, kind, paise));
      this.renderer.removeAttribute(this.host, 'aria-busy');
      this.renderer.removeStyle(this.host, 'min-width'); // the final text is that wide anyway
    };
    // Hidden amounts (R48, not for plain counts): nothing to count — the mask at once.
    if (!Number.isFinite(to) || from === to || prefersReducedMotion() || (hidden && kind !== 'int')) return finish();

    // Paise only when the target has them; the 'int' / 'inr0' formats round anyway.
    const step = kind === 'inr' && paise ? 100 : 1;
    this.holdWidth(format(to, kind, paise));
    const start = performance.now();
    this.renderer.setAttribute(this.host, 'aria-busy', 'true');
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      if (t >= 1) return finish();
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic: fast, then settles
      const value = Math.round((from + (to - from) * eased) * step) / step;
      this.shown = value;
      this.write(format(value, kind, paise));
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /**
   * No jiggle while counting (2026-12-10): "₹0" → "₹45,230" grows every frame and pushed the cards around it. Write
   * the FINAL text once, keep its width as min-width until the count ends, and use equal-width digits — the number
   * still counts, nothing around it moves.
   */
  private holdWidth(finalText: string): void {
    this.renderer.setStyle(this.host, 'font-variant-numeric', 'tabular-nums');
    if (getComputedStyle(this.host).display === 'inline') this.renderer.setStyle(this.host, 'display', 'inline-block');
    this.write(finalText);
    this.renderer.setStyle(this.host, 'min-width', `${this.host.getBoundingClientRect().width}px`);
  }

  private write(text: string): void {
    const dot = this.splitPaise() ? text.lastIndexOf('.') : -1;
    if (dot < 0) {
      this.renderer.setProperty(this.host, 'textContent', text);
      return;
    }
    // Two plain spans, rebuilt each frame (cheap: a few per second for 600 ms). Global classes, because Angular's
    // component styles don't reach elements created here.
    this.renderer.setProperty(this.host, 'textContent', '');
    for (const [cls, part] of [['money__rupees', text.slice(0, dot)], ['money__paise', text.slice(dot)]]) {
      const span = this.renderer.createElement('span') as HTMLElement;
      this.renderer.addClass(span, cls);
      this.renderer.setProperty(span, 'textContent', part);
      this.renderer.appendChild(this.host, span);
    }
  }
}
