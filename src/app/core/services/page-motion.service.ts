import { Injectable, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, Router, ViewTransitionInfo } from '@angular/router';
import { prefersReducedMotion } from '../../shared/utils/motion';
import { routeFlag } from '../layout/route-flag';

const pathOf = (s: ActivatedRouteSnapshot | null): string => (s ? s.url.map((u) => '/' + u.path).join('') + pathOf(s.firstChild) : '');
const tripIn = (path: string): string | undefined => /^\/budgets\/trips\/([^/]+)$/.exec(path)?.[1];

/** v26.1 (R125 AC2): the ring in sight is the one that moves. One scrolled away would come flying in from outside. */
function markRing(): void {
  const rings = [...document.querySelectorAll('.ring-mark')];
  const seen = rings.find((ring) => {
    const { top, bottom, width } = ring.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < innerHeight;
  });
  for (const ring of rings) ring.classList.toggle('ring-mark--main', ring === seen);
}

/**
 * Changing pages (v24.1, R120 AC14 and AC18, design §79.6) with the browser's view transitions: a trip's card grows into its page and back,
 * everything else is a quick fade of the page; menu and bottom bar stand still. The looks are in styles.scss (`html[data-moving]`).
 */
@Injectable({ providedIn: 'root' })
export class PageMotion {
  /** The trip whose card moves now (TripCard marks itself). */
  readonly trip = signal<string | null>(null);
  private readonly router = inject(Router);
  private swiped = false;
  private latest?: ViewTransitionInfo['transition'];

  constructor() {
    // iOS slides the page itself on a swipe from the edge: not a second time.
    addEventListener('popstate', (e) => (this.swiped = (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true), { capture: true });
  }

  start({ transition, from, to }: ViewTransitionInfo): void {
    const nav = this.router.currentNavigation();
    const [before, after] = [pathOf(from), pathOf(to)];
    const swiped = this.swiped && nav?.trigger === 'popstate';
    this.swiped = false;
    const still =
      swiped ||
      prefersReducedMotion() ||
      !nav?.previousNavigation || // the first page
      before === after || // only the query
      nav.extras.info === 'still' || // another card beside the list (v26.0)
      routeFlag(from, 'bare') !== routeFlag(to, 'bare') || // signing in and out
      !!document.querySelector('.cdk-overlay-backdrop, mat-snack-bar-container'); // it would be drawn over them
    if (still) return transition.skipTransition();

    const trip = (before === '/budgets' && tripIn(after)) || (after === '/budgets' && tripIn(before)) || null;
    this.trip.set(trip);
    const open = routeFlag(from, 'bare');
    if (open) markRing();
    if (trip) document.getElementById('trip-' + trip)?.classList.add('trip-card--moving'); // the picture of the old page is next
    this.latest = transition;
    document.documentElement.dataset['moving'] = open ? 'public' : trip ? 'card' : 'fade';
    const done = () => {
      if (this.latest !== transition) return; // a newer one runs
      delete document.documentElement.dataset['moving'];
      this.trip.set(null);
    };
    transition.finished.then(done, done);
  }
}
