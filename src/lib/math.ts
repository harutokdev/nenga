export const TAU = Math.PI * 2;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Progress of `t` through the span [from, to], clamped to 0..1. */
export const span = (t: number, from: number, to: number): number => clamp01((t - from) / (to - from));

export const smooth = (x: number): number => x * x * (3 - 2 * x);
export const easeOut = (x: number): number => 1 - (1 - x) ** 3;
export const easeIn = (x: number): number => x ** 3;
export const easeInOut = (x: number): number => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

/**
 * Damped spring from 0 to 1, as a pure function of the seconds since release.
 * Pure functions of time keep every frame reproducible, so replay and stills always match.
 */
export function spring(seconds: number, frequency = 1.6, damping = 5): number {
  if (seconds <= 0) return 0;
  const w = TAU * frequency;
  return 1 - Math.exp(-damping * seconds) * (Math.cos(w * seconds) + (damping / w) * Math.sin(w * seconds));
}

/** A short bump: 0 at both ends of the span, 1 in the middle. */
export const bump = (t: number, from: number, to: number): number => Math.sin(Math.PI * span(t, from, to));

/** Small seeded generator, so the same card always looks the same. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
