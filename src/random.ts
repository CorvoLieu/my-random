/** One home for randomness, shared by the wheel and the stick race. */

export type Rng = () => number;

/** Cryptographically strong, uniform in [0, 1). Used for the actual winner draw. */
export const secureRandom: Rng = () =>
  crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** Deterministic PRNG (mulberry32), uniform in [0, 1). For animation choreography and tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform integer in [0, n). Throws if n is not a positive integer. */
export function pickIndex(n: number, rng: Rng = secureRandom): number {
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`pickIndex: n must be a positive integer, got ${n}`);
  }
  return Math.floor(rng() * n);
}

/** Fisher-Yates shuffle, in place. Returns the same array for convenience. */
export function shuffle<T>(arr: T[], rng: Rng = secureRandom): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
