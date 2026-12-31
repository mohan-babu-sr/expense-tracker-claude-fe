import { ActivatedRouteSnapshot } from '@angular/router';

export type RouteFlag = 'bare' | 'focus' | 'full' | 'quiet' | 'public';

/** True when the current route (or any parent) has `data: { [key]: true }` — `bare`: the auth pages (design §8.5);
 *  `focus` (v16.7, R72 AC3): a task page (Add several) — no bottom bar on the phone, its own footer is docked;
 *  `full` (v21.0, design §72.2): over the whole width, no padding: the page brings its own (v26.1: all bare pages);
 *  `quiet` (v26.1, design §82.4): no loading or connection bar, needs no answer from the server (the landing page);
 *  `public` (v26.1, design §82.2): dark green at the top, so the status bar is green too. */
export function routeFlag(snapshot: ActivatedRouteSnapshot | null, key: RouteFlag): boolean {
  for (let r = snapshot; r; r = r.firstChild) {
    if (r.data[key]) return true;
  }
  return false;
}
