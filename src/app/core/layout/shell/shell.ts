import { Component, ElementRef, Injector, Signal, afterNextRender, afterRenderEffect, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatSidenavContainer, MatSidenavContent } from '@angular/material/sidenav';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { BAR_HIDE_AFTER_PX, BAR_SHOW_AFTER_PX } from '../../../shared/utils/layout-constants';
import { haptic, prefersReducedMotion } from '../../../shared/utils/motion';
import { LaptopKeys } from '../../services/laptop-keys.service';
import { SlimBarService } from '../../services/slim-bar.service';
import { AppBadgeService } from '../../services/app-badge.service';
import { InstallService } from '../../services/install.service';
import { SettingsService } from '../../services/settings.service';
import { SetupReturnService } from '../../services/setup-return.service';
import { LayoutService } from '../../services/layout.service';
import { LoadingService } from '../../services/loading.service';
import { RefreshService } from '../../services/refresh.service';
import { RouteFlag, routeFlag } from '../route-flag';

/** R35 AC1: pull (damped px) that triggers a refresh, and the most the indicator moves. */
const PULL_THRESHOLD = 72;
const PULL_MAX = 110;

/**
 * App shell (R10, design §5; v14.0 R45 / design §25.1 — by `LayoutService.navMode`).
 * `side` (≥ 1240px): side nav always open beside the content.
 * `rail` (600–1239px): 80px navigation rail always open beside the content (Add at its top).
 * `bar` (< 600px): top toolbar + floating bottom bar; v16.3 (R68 AC1): the bar's More sheet replaced the ☰ drawer.
 * Bare pages (Welcome, sign in, …): no navigation at all, content centred (design §8.5).
 *
 * There is ONE <router-outlet>: the layout switches around it, so resizing the window never
 * destroys and re-creates the current page (which would lose its state).
 */
@Component({
  selector: 'app-shell',
  standalone: false,
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  private readonly router = inject(Router);
  private readonly pageOpened = this.router.events.pipe(filter((e) => e instanceof NavigationEnd));
  private readonly layout = inject(LayoutService);
  /** R45: which navigation the shell draws. */
  protected readonly navMode = this.layout.navMode;
  /** Phone layout (bottom bar + toolbar). */
  protected readonly isBar = computed(() => this.navMode() === 'bar');
  protected readonly slim = inject(SlimBarService);
  protected readonly isLoading = inject(LoadingService).isLoading;

  /**
   * R46 AC1 (design §25.2): the phone's bottom bar slides away while scrolling down and comes back on the way up, at
   * the top / bottom of the page, after a page change and when keyboard focus reaches it.
   */
  protected readonly barHidden = signal(false);
  private lastScrollTop = 0;
  /** Distance scrolled in the current direction (+ down, − up) since the last change of direction. */
  private scrollRun = 0;

  // ---- Pull to refresh (R35 AC1, design §19.4) — installed app only; a browser tab has its own. -------------
  private readonly install = inject(InstallService);
  protected readonly setupReturn = inject(SetupReturnService);
  private readonly refreshService = inject(RefreshService);
  private readonly scroller = viewChild(MatSidenavContent, { read: ElementRef });
  private readonly container = viewChild(MatSidenavContainer);
  /** Finger distance shown (px, damped); 0 = indicator hidden. */
  protected readonly pull = signal(0);
  protected readonly refreshing = signal(false);
  /** Pull distance that triggers a refresh. */
  protected readonly threshold = PULL_THRESHOLD;
  private startY: number | null = null;

  constructor() {
    // v26.1 (R125, design §82.2): the phone's status bar is green on the green pages.
    const settings = inject(SettingsService);
    const green = this.routeSignal('public', false);
    effect(() => settings.publicPage.set(green()));
    inject(LaptopKeys); // R120 AC17: listens for N, / and ?
    this.keepPlaces();
    inject(AppBadgeService); // R56 AC2: keeps the installed app's icon count up to date (no-op where unsupported)
    // R46 AC1: a new page starts with the bar shown.
    this.pageOpened.pipe(takeUntilDestroyed()).subscribe(() => this.barHidden.set(false));
    // R45: the sidenav changes width (240px side nav ↔ 80px rail ↔ phone drawer) without opening or closing, and
    // the container only measures it on open/close — re-measure after each layout switch has been drawn.
    afterRenderEffect(() => {
      this.navMode();
      this.bare();
      this.container()?.updateContentMargins();
    });
    afterNextRender(() => {
      const el = this.scroller()?.nativeElement as HTMLElement | undefined;
      if (!el) return;
      el.addEventListener('scroll', () => this.onScroll(el), { passive: true });
      // Passive listeners: scrolling is never delayed. overscroll-behavior (SCSS) stops the bounce instead.
      el.addEventListener('touchstart', (e) => this.onTouchStart(e, el), { passive: true });
      el.addEventListener('touchmove', (e) => this.onTouchMove(e, el), { passive: true });
      el.addEventListener('touchend', () => this.onTouchEnd(), { passive: true });
      el.addEventListener('touchcancel', () => this.reset(), { passive: true });
    });
  }

  /** The slim bar was tapped. */
  protected toTop(heading: HTMLElement): void {
    this.scroller()?.nativeElement.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    heading.tabIndex = -1; // the bar goes away with the focus in it
    heading.focus({ preventScroll: true });
  }

  /** v24.1 (R120 AC14): another page starts at its top; Back goes to where that page was. */
  private keepPlaces(): void {
    const injector = inject(Injector);
    const places = new Map<string, number>();
    const pageOf = (url: string) => {
      const { root, queryParams } = this.router.parseUrl(url);
      const path = root.children['primary']?.segments.join('/') ?? '';
      return path === 'settings' ? `${path}?${queryParams['tab'] ?? ''}` : path; // each page of Settings is one
    };
    let left = '';
    let back = false;
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      const el = this.scroller()?.nativeElement as HTMLElement | undefined;
      if (e instanceof NavigationStart) {
        left = pageOf(this.router.url);
        back = e.navigationTrigger === 'popstate';
        if (el) places.set(left, el.scrollTop);
      } else if (e instanceof NavigationEnd) {
        const page = pageOf(e.urlAfterRedirects);
        if (!el || page === left) return;
        if (back) afterNextRender(() => (el.scrollTop = places.get(page) ?? 0), { injector });
        else el.scrollTop = 0; // before the page is drawn: it may go to a part of itself then (Privacy policy › How long)
      }
    });
  }

  private onScroll(el: HTMLElement): void {
    const top = el.scrollTop;
    const delta = top - this.lastScrollTop;
    this.lastScrollTop = top;
    const atEdge = top <= 0 || top + el.clientHeight >= el.scrollHeight - 2;
    if (!this.isBar() || atEdge) {
      this.scrollRun = 0;
      this.barHidden.set(false);
      return;
    }
    // Same direction → add up; a change of direction starts a new run (signals ignore same-value sets).
    this.scrollRun = Math.sign(delta) === Math.sign(this.scrollRun) ? this.scrollRun + delta : delta;
    if (this.scrollRun > BAR_HIDE_AFTER_PX) this.barHidden.set(true);
    else if (this.scrollRun < -BAR_SHOW_AFTER_PX) this.barHidden.set(false);
  }

  private onTouchStart(e: TouchEvent, el: HTMLElement): void {
    // Phone and tablet (installed app); a laptop with the side nav has no touch pull.
    const enabled = this.install.isStandalone() && this.navMode() !== 'side' && !this.bare() && !this.refreshing();
    this.startY = enabled && e.touches.length === 1 && el.scrollTop <= 0 ? e.touches[0].clientY : null;
  }

  private onTouchMove(e: TouchEvent, el: HTMLElement): void {
    if (this.startY === null) return;
    const dy = e.touches[0].clientY - this.startY;
    if (dy <= 0 || el.scrollTop > 0) {
      this.pull.set(0); // scrolling up / page moved: not a pull
      return;
    }
    this.pull.set(Math.min(dy * 0.5, PULL_MAX)); // damped: the indicator moves slower than the finger
  }

  private onTouchEnd(): void {
    if (this.startY === null) return;
    const fire = this.pull() >= PULL_THRESHOLD;
    this.startY = null;
    if (!fire) {
      this.pull.set(0);
      return;
    }
    this.refreshing.set(true);
    this.pull.set(PULL_THRESHOLD);
    haptic();
    this.refreshService.refresh();
    // Pages show the global progress bar while they load; the spinner here is just confirmation.
    setTimeout(() => this.reset(), 700);
  }

  private reset(): void {
    this.startY = null;
    this.pull.set(0);
    this.refreshing.set(false);
  }

  /** Bare until the first page is known: before that there's nothing to navigate to. */
  protected readonly bare = this.routeSignal('bare', true);
  /** v16.7 (R72 AC3): a task page — the phone shows no bottom bar. */
  protected readonly focus = this.routeSignal('focus', false);
  /** v21.0 (design §72.2), v26.1: the whole width, no padding. */
  protected readonly full = this.routeSignal('full', false);
  /** v26.1 (design §82.4): the landing page needs no server, so no loading or connection bar. */
  protected readonly quiet = this.routeSignal('quiet', false);

  /**
   * The current page's flag, read again after every page change. v19.1 (R99, design §58): the shell is drawn only after
   * the start-up "who am I?" check, and the first page may have finished opening by then — its NavigationEnd is missed.
   * So a page that is already open is read at once; `untilOpen` is only for a first page still on its way.
   */
  private routeSignal(key: RouteFlag, untilOpen: boolean): Signal<boolean> {
    const read = () => routeFlag(this.router.routerState.snapshot.root, key);
    return toSignal(this.pageOpened.pipe(map(read)), { initialValue: this.router.navigated ? read() : untilOpen });
  }
}
