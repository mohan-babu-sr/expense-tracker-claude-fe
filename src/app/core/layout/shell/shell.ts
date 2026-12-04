import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSidenavContent } from '@angular/material/sidenav';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { haptic } from '../../../shared/utils/motion';
import { InstallService } from '../../services/install.service';
import { LayoutService } from '../../services/layout.service';
import { LoadingService } from '../../services/loading.service';
import { RefreshService } from '../../services/refresh.service';

/** R35 AC1: pull (damped px) that triggers a refresh, and the most the indicator moves. */
const PULL_THRESHOLD = 72;
const PULL_MAX = 110;

/** True when the current route (or any parent) has `data: { bare: true }` — the auth pages (design §8.5). */
function isBareRoute(snapshot: ActivatedRouteSnapshot | null): boolean {
  for (let r = snapshot; r; r = r.firstChild) {
    if (r.data['bare']) return true;
  }
  return false;
}

/**
 * App shell (R10, design §5).
 * Laptop (≥ 960px): side nav always open beside the content.
 * Mobile (< 960px): top toolbar + floating bottom bar; the side nav is a drawer opened by the toolbar ☰ (v5.1).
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
  protected readonly isMobile = inject(LayoutService).isMobile;
  protected readonly isLoading = inject(LoadingService).isLoading;

  /** Phone drawer state (v5.1). Closes after every navigation, i.e. after tapping a page in it. */
  protected readonly drawerOpen = signal(false);

  /** A link tapped in the phone drawer closes it — also when it's the page you're already on (no navigation). */
  protected onDrawerClick(event: MouseEvent): void {
    if (this.isMobile() && (event.target as HTMLElement).closest('a')) this.drawerOpen.set(false);
  }

  // ---- Pull to refresh (R35 AC1, design §19.4) — installed app only; a browser tab has its own. -------------
  private readonly install = inject(InstallService);
  private readonly refreshService = inject(RefreshService);
  private readonly scroller = viewChild(MatSidenavContent, { read: ElementRef });
  /** Finger distance shown (px, damped); 0 = indicator hidden. */
  protected readonly pull = signal(0);
  protected readonly refreshing = signal(false);
  /** Pull distance that triggers a refresh. */
  protected readonly threshold = PULL_THRESHOLD;
  private startY: number | null = null;

  constructor() {
    afterNextRender(() => {
      const el = this.scroller()?.nativeElement as HTMLElement | undefined;
      if (!el) return;
      // Passive listeners: scrolling is never delayed. overscroll-behavior (SCSS) stops the bounce instead.
      el.addEventListener('touchstart', (e) => this.onTouchStart(e, el), { passive: true });
      el.addEventListener('touchmove', (e) => this.onTouchMove(e, el), { passive: true });
      el.addEventListener('touchend', () => this.onTouchEnd(), { passive: true });
      el.addEventListener('touchcancel', () => this.reset(), { passive: true });
    });
  }

  private onTouchStart(e: TouchEvent, el: HTMLElement): void {
    const enabled = this.install.isStandalone() && this.isMobile() && !this.bare() && !this.refreshing();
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

  /** Starts as bare: before the first navigation finishes there's nothing to navigate to. */
  protected readonly bare = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => {
        this.drawerOpen.set(false);
        return isBareRoute(this.router.routerState.snapshot.root);
      }),
    ),
    { initialValue: true },
  );
}
