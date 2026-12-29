import { ActivatedRouteSnapshot } from '@angular/router';

export type RouteFlag = 'bare' | 'focus' | 'reading' | 'full';

/** True when the current route (or any parent) has `data: { [key]: true }` — `bare`: the auth pages (design §8.5);
 *  `focus` (v16.7, R72 AC3): a task page (Add several) — no bottom bar on the phone, its own footer is docked;
 *  `reading` (v17.3, design §38.2): a bare page with a wider column for long text (Terms, Privacy);
 *  `full` (v21.0, design §72.2): a bare page over the whole width with its own header (the landing page). */
export function routeFlag(snapshot: ActivatedRouteSnapshot | null, key: RouteFlag): boolean {
  for (let r = snapshot; r; r = r.firstChild) {
    if (r.data[key]) return true;
  }
  return false;
}
