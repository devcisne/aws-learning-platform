// A share as a whole percent. Nothing out of nothing is 0, not NaN.
export const toPercent = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);
