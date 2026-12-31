import { prefersReducedMotion } from '../utils/motion';

/** v26.1 (R125, design §82.1): runs from one number to another, fast first. With Reduce motion the end value at once. Returns the stop. */
export function rollNumber(from: number, to: number, ms: number, show: (n: number) => void): () => void {
  if (prefersReducedMotion() || from === to) {
    show(to);
    return () => undefined;
  }
  const start = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const part = Math.min(1, Math.max(0, (now - start) / ms));
    show(part === 1 ? to : Math.round(from + (to - from) * (1 - (1 - part) ** 4)));
    if (part < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
