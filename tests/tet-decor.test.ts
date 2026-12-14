import { describe, expect, it } from "vitest";
import { petalParams } from "../src/tet-decor";
import { seededRng } from "../src/random";

describe("petalParams", () => {
  it("keeps every value in its expected range", () => {
    const rng = seededRng(1);
    for (let i = 0; i < 500; i++) {
      const p = petalParams(rng);
      expect(p.xPct).toBeGreaterThanOrEqual(0);
      expect(p.xPct).toBeLessThan(100);
      expect(p.durationS).toBeGreaterThanOrEqual(9);
      expect(p.durationS).toBeLessThan(16);
      expect(p.delayS).toBeLessThanOrEqual(0);
      expect(p.delayS).toBeGreaterThan(-p.durationS);
      expect(p.sizePx).toBeGreaterThanOrEqual(6);
      expect(p.sizePx).toBeLessThan(13);
      expect(p.driftPx).toBeGreaterThanOrEqual(20);
      expect(p.driftPx).toBeLessThan(80);
    }
  });

  it("is deterministic for a given rng sequence", () => {
    expect(petalParams(seededRng(42))).toEqual(petalParams(seededRng(42)));
  });
});
