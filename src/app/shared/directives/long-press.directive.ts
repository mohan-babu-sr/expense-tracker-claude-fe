import { Directive, ElementRef, NgZone, OnDestroy, afterNextRender, inject, input, output } from '@angular/core';

/** How long the finger stays down (ms). */
const HOLD_MS = 500;
/** Movement that turns a hold into a scroll / swipe (px). */
const MOVE_PX = 10;

/**
 * Press and hold (v14.3, R58 AC1, design §25.11): `<div appLongPress (longPress)="select()">`. Fires after 500 ms
 * without moving more than 10px (a scroll or swipe cancels it, as does lifting the finger). The click that follows the
 * release is swallowed — a long-press never also counts as a tap — and so is the browser's own long-press menu.
 * Touch and pen only: a mouse has right-click and the ⋮ menu's "Select".
 */
@Directive({
  selector: '[appLongPress]',
  standalone: false,
})
export class LongPressDirective implements OnDestroy {
  /** Off → nothing happens. */
  readonly appLongPress = input(true);
  readonly longPress = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private timer?: ReturnType<typeof setTimeout>;
  private start: { x: number; y: number } | null = null;
  private fired = false;
  private readonly cleanup: (() => void)[] = [];

  constructor() {
    afterNextRender(() => {
      const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts: AddEventListenerOptions = {}) => {
        this.host.addEventListener(type, fn as EventListener, opts);
        this.cleanup.push(() => this.host.removeEventListener(type, fn as EventListener, opts));
      };
      // Outside Angular: pointer moves must not run change detection; only the long-press itself re-enters.
      this.zone.runOutsideAngular(() => {
        on('pointerdown', (e) => this.onDown(e), { passive: true });
        on('pointermove', (e) => this.onMove(e), { passive: true });
        on('pointerup', () => this.cancel(), { passive: true });
        on('pointercancel', () => this.cancel(), { passive: true });
        on('scroll', () => this.cancel(), { passive: true, capture: true });
        on('contextmenu', (e) => this.fired && e.preventDefault());
        // Capture: the click after a long-press, before the row's own (click) handlers.
        on(
          'click',
          (e) => {
            if (!this.fired) return;
            this.fired = false;
            e.preventDefault();
            e.stopPropagation();
          },
          { capture: true },
        );
      });
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.cleanup.forEach((fn) => fn());
  }

  private onDown(e: PointerEvent): void {
    this.fired = false;
    if (!this.appLongPress() || e.pointerType === 'mouse' || !e.isPrimary) return;
    this.start = { x: e.clientX, y: e.clientY };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.start = null;
      this.fired = true;
      this.zone.run(() => this.longPress.emit());
    }, HOLD_MS);
  }

  private onMove(e: PointerEvent): void {
    if (!this.start) return;
    if (Math.hypot(e.clientX - this.start.x, e.clientY - this.start.y) > MOVE_PX) this.cancel();
  }

  private cancel(): void {
    clearTimeout(this.timer);
    this.start = null;
  }
}
