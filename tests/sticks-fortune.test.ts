import { describe, expect, it } from "vitest";
import { BLESSINGS, TIERS, pickFortune } from "../src/sticks/fortune";
import { seededRng } from "../src/random";

describe("BLESSINGS", () => {
  it("is non-empty with no duplicate phrases", () => {
    expect(BLESSINGS.length).toBeGreaterThan(0);
    const phrases = BLESSINGS.map((b) => b.phrase);
    expect(new Set(phrases).size).toBe(phrases.length);
  });
});

describe("pickFortune", () => {
  it("is deterministic for a given seed", () => {
    for (const seed of [1, 2, 3, 42, 1000]) {
      expect(pickFortune(seededRng(seed))).toEqual(pickFortune(seededRng(seed)));
    }
  });

  it("can reach every tier", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 500 && seen.size < TIERS.length; seed++) {
      seen.add(pickFortune(seededRng(seed)).tier);
    }
    expect(seen).toEqual(new Set(TIERS));
  });

  it("can reach more than one blessing", () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 500; seed++) {
      seen.add(pickFortune(seededRng(seed)).blessing.phrase);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
