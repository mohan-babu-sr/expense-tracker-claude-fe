import { hasShapes } from '../shared/utils/page-shape';

/** Home's lazy chunk (the route's import). */
export const loadHome = () => import('../features/dashboard/dashboard-module').then((m) => m.DashboardModule);

/**
 * v18.6 (R93 AC3, design §53.2): fetches Home's code while the "who am I?" check runs, instead of after it. Page shapes
 * are kept only while someone is signed in on this device, so a signed-out visitor still doesn't download it.
 */
export function loadHomeEarly(): void {
  if (!['/', '/dashboard'].includes(location.pathname) || !hasShapes()) return;
  loadHome().catch(() => undefined); // offline or a new version: the route tries again and shows its own error
}
