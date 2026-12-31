import { prefersReducedMotion } from '../../shared/utils/motion';

/** v26.1 (R125 AC13, design §82.5): time for the ring to close with its tick before the next page. Nothing with Reduce motion. */
export const ringClosed = (): Promise<void> => new Promise((done) => (prefersReducedMotion() ? done() : setTimeout(done, 420)));
