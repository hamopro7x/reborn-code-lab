/** Provider timestamps arrive in seconds or milliseconds; cycle and link filters compare milliseconds. */
export function epochMs(value: unknown): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 100_000_000_000 ? Math.round(n * 1000) : n;
}
