import { BreakpointObserver } from '@angular/cdk/layout';
import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, distinctUntilChanged, map, shareReplay } from 'rxjs';

/** Must equal `$mobile-max` in shared/styles/_breakpoints.scss. */
export const MOBILE_QUERY = '(max-width: 959.98px)';
/** v14.0 (R45): must equal `$phone-max` / `$side-nav-min` in _breakpoints.scss. */
export const PHONE_QUERY = '(max-width: 599.98px)';
export const NARROW_LAPTOP_QUERY = '(min-width: 960px) and (max-width: 1199.98px)';
export const SIDE_NAV_QUERY = '(min-width: 1240px)';
/** R45 AC4: a mouse / trackpad that can hover (a touch screen can't). */
export const HOVER_QUERY = '(hover: hover)';

/**
 * How the app is navigated (R45 AC1, design §25.1):
 * - `bar`  — phone (< 600px): top toolbar + floating bottom bar with the centre Add, ☰ drawer.
 * - `rail` — tablet / small laptop (600–1239px): 80px navigation rail with Add at the top.
 * - `side` — laptop (≥ 1240px): the full side nav.
 */
export type NavMode = 'bar' | 'rail' | 'side';

/**
 * Layout by width. Two independent questions:
 * - `isMobile` (< 960px): narrow content — cards instead of the table, compact forms (R10).
 * - `navMode`: which navigation (and, from T181, dialog size) — R45.
 * Uses the CDK BreakpointObserver so TypeScript and SCSS switch at exactly the same width.
 */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  private readonly breakpoints = inject(BreakpointObserver);

  /** Emits true below 960px. Replays the latest value to new subscribers. */
  readonly isMobile$: Observable<boolean> = this.watch(MOBILE_QUERY);

  /** Same value as a signal — handy in templates: `@if (layout.isMobile()) { … }`. */
  readonly isMobile = toSignal(this.isMobile$, { initialValue: this.breakpoints.isMatched(MOBILE_QUERY) });

  /** Below 600px (phones). */
  readonly isPhone = toSignal(this.watch(PHONE_QUERY), { initialValue: this.breakpoints.isMatched(PHONE_QUERY) });
  private readonly isSideNav = toSignal(this.watch(SIDE_NAV_QUERY), {
    initialValue: this.breakpoints.isMatched(SIDE_NAV_QUERY),
  });

  /** v19.2: 960–1199px — little room beside the rail; must equal the `narrow-laptop` mixin. */
  readonly isNarrowLaptop = toSignal(this.watch(NARROW_LAPTOP_QUERY), { initialValue: this.breakpoints.isMatched(NARROW_LAPTOP_QUERY) });

  /** R45 AC1. */
  readonly navMode = computed<NavMode>(() => (this.isPhone() ? 'bar' : this.isSideNav() ? 'side' : 'rail'));

  /** R45 AC3: forms open full screen only on the phone; tablets and laptops get a centred dialog. */
  readonly fullScreenForms = computed(() => this.navMode() === 'bar');

  /** R45 AC4: false on touch screens — hover-only actions must show another way (⋯). */
  readonly hasHover = toSignal(this.watch(HOVER_QUERY), { initialValue: this.breakpoints.isMatched(HOVER_QUERY) });

  private watch(query: string): Observable<boolean> {
    return this.breakpoints.observe(query).pipe(
      map((state) => state.matches),
      distinctUntilChanged(),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
  }
}
