import { Directive, ElementRef, NgZone, OnDestroy, afterNextRender, inject, input, output, signal } from '@angular/core';
import { haptic, prefersReducedMotion } from '../utils/motion';

/** Movement before we decide "horizontal swipe" vs "vertical scroll". */
const LOCK_PX = 10;
/** Share of the row's width the finger must travel to trigger the action. */
const TRIGGER_RATIO = 0.35;

/**
 * Swipe a row sideways on touch screens (R35 AC2, design §19.4):
 *   <div [appSwipeActions]="canSwipe" (swipeLeft)="delete()" (swipeRight)="edit()">
 * The host follows the finger through the CSS variable `--swipe-x` (px) and gets the classes `swiping`,
 * `swipe-left` / `swipe-right` (which side is revealed) and `swipe-ready` (released now = action). Released past 35% of
 * its width → emits, then snaps back. A gesture that starts mostly vertical is left to the page (it scrolls), and
 * `touch-action: pan-y` keeps the browser from panning sideways. A swipe never also counts as a tap.
 * Mouse / laptop: nothing happens (touch events only).
 */
@Directive({
  selector: '[appSwipeActions]',
  standalone: false,
  host: {
    '[class.swipe-enabled]': 'appSwipeActions()',
    '[class.swiping]': 'dx() !== 0',
    '[class.swipe-left]': 'dx() < 0',
    '[class.swipe-right]': 'dx() > 0',
    '[class.swipe-ready]': 'ready()',
    '[style.--swipe-x.px]': 'dx()',
  },
})
export class SwipeActionsDirective implements OnDestroy {
  /** Off → plain row (e.g. someone else's expense, R23). */
  readonly appSwipeActions = input(true);
  readonly swipeLeft = output<void>();
  readonly swipeRight = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  protected readonly dx = signal(0);
  protected readonly ready = signal(false);

  private start: { x: number; y: number } | null = null;
  private axis: 'x' | 'y' | null = null;
  private suppressClick = false;
  private readonly cleanup: (() => void)[] = [];

  constructor() {
    afterNextRender(() => {
      const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts: AddEventListenerOptions) => {
        this.host.addEventListener(type, fn as EventListener, opts);
        this.cleanup.push(() => this.host.removeEventListener(type, fn as EventListener, opts));
      };
      on('touchstart', (e) => this.onStart(e), { passive: true });
      on('touchmove', (e) => this.onMove(e), { passive: true });
      on('touchend', () => this.onEnd(), { passive: true });
      on('touchcancel', () => this.reset(), { passive: true });
      // Capture phase: swallow the click the browser fires after a swipe, before the row's (click) handlers.
      on(
        'click',
        (e) => {
          if (!this.suppressClick) return;
          this.suppressClick = false;
          e.stopPropagation();
          e.preventDefault();
        },
        { capture: true },
      );
    });
  }

  ngOnDestroy(): void {
    this.cleanup.forEach((fn) => fn());
  }

  private onStart(e: TouchEvent): void {
    if (!this.appSwipeActions() || e.touches.length !== 1) return;
    this.start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    this.axis = null;
    this.suppressClick = false;
  }

  private onMove(e: TouchEvent): void {
    if (!this.start) return;
    const dx = e.touches[0].clientX - this.start.x;
    const dy = e.touches[0].clientY - this.start.y;
    if (!this.axis) {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      this.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    if (this.axis !== 'x') return; // vertical: the page scrolls, the row stays put
    const width = this.host.offsetWidth || 1;
    const clamped = Math.max(-width * 0.6, Math.min(width * 0.6, dx));
    this.zone.run(() => {
      this.dx.set(clamped);
      this.ready.set(Math.abs(clamped) >= width * TRIGGER_RATIO);
    });
  }

  private onEnd(): void {
    if (!this.start) return;
    const wasSwipe = this.axis === 'x' && this.dx() !== 0;
    const fire = this.ready() ? (this.dx() < 0 ? 'left' : 'right') : null;
    this.start = null;
    this.axis = null;
    this.suppressClick = wasSwipe;
    // The suppressed click (if the browser sends one) comes right after touchend; drop the flag soon after.
    if (wasSwipe) setTimeout(() => (this.suppressClick = false), 400);
    this.zone.run(() => {
      this.reset();
      if (fire) {
        haptic();
        // Let the row start snapping back before a dialog covers it.
        setTimeout(() => (fire === 'left' ? this.swipeLeft.emit() : this.swipeRight.emit()), prefersReducedMotion() ? 0 : 120);
      }
    });
  }

  private reset(): void {
    this.start = null;
    this.dx.set(0);
    this.ready.set(false);
  }
}
