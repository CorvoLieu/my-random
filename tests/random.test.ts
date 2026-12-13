import { describe, expect, it } from "vitest";
import { pickIndex, seededRng, shuffle } from "../src/random";

describe("seededRng", () => {
  it("stays in [0, 1)", () => {
    const rng = seededRng(1);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("is deterministic for a given seed", () => {
    const a = seededRng(42);
    const b = seededRng(42);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("differs between seeds", () => {
    const a = seededRng(1);
    const b = seededRng(2);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).not.toEqual(seqB);
  });
});

describe("pickIndex", () => {
  it("throws on n < 1", () => {
    expect(() => pickIndex(0, seededRng(1))).toThrow();
    expect(() => pickIndex(-1, seededRng(1))).toThrow();
  });

  it("throws on a non-integer n", () => {
    expect(() => pickIndex(1.5, seededRng(1))).toThrow();
  });

  it("returns a uniform integer in [0, n)", () => {
    const n = 6,
      buckets = new Array(n).fill(0),
      draws = 60000;
    const rng = seededRng(12345);
    for (let i = 0; i < draws; i++) {
      const idx = pickIndex(n, rng);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(n);
      buckets[idx]++;
    }
    const expected = draws / n;
    for (const count of buckets) {
      expect(count).toBeGreaterThan(expected * 0.95);
      expect(count).toBeLessThan(expected * 1.05);
    }
  });
});

describe("shuffle", () => {
  it("returns a permutation of the input", () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8];
    const original = [...arr];
    const result = shuffle(arr, seededRng(7));
    expect(result).toBe(arr);
    expect([...result].sort()).toEqual([...original].sort());
  });
});
