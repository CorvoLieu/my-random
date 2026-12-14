import { describe, expect, it } from "vitest";
import { clackRateHz, climaxDrumRateHz } from "../src/sticks/sfx";

describe("clackRateHz", () => {
  it("is faster the harder the cup shakes", () => {
    expect(clackRateHz(0)).toBeLessThan(clackRateHz(0.5));
    expect(clackRateHz(0.5)).toBeLessThan(clackRateHz(1));
  });

  it("clamps out-of-range input to [0, 1]'s rates", () => {
    expect(clackRateHz(-1)).toBe(clackRateHz(0));
    expect(clackRateHz(2)).toBe(clackRateHz(1));
  });

  it("is always positive, even at rest", () => {
    expect(clackRateHz(0)).toBeGreaterThan(0);
  });
});

describe("climaxDrumRateHz", () => {
  it("accelerates as the climax builds", () => {
    expect(climaxDrumRateHz(0)).toBeLessThan(climaxDrumRateHz(0.5));
    expect(climaxDrumRateHz(0.5)).toBeLessThan(climaxDrumRateHz(1));
  });

  it("clamps out-of-range input to [0, 1]'s rates", () => {
    expect(climaxDrumRateHz(-1)).toBe(climaxDrumRateHz(0));
    expect(climaxDrumRateHz(2)).toBe(climaxDrumRateHz(1));
  });
});
