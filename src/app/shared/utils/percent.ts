/** 43.4 → 43. A little over 100 never reads "100%" (v23.2, R117 AC5): 100.2 → 101. */
export function wholePercent(percent: number): number {
  return percent > 100 ? Math.max(101, Math.round(percent)) : Math.round(percent);
}
