import { describe, expect, it } from "vitest";
import { cupGeometry, layoutSticks } from "../src/sticks/layout";

const W = 300;
const H = 420;
const EPS = 1e-6;

describe("layoutSticks", () => {
  it("keeps every stick's base within the cup mouth", () => {
    for (const n of [1, 2, 3, 5, 12, 30, 45, 60]) {
      const { cx, mouthWidth } = cupGeometry(W, H);
      const left = cx - mouthWidth / 2;
      const right = cx + mouthWidth / 2;
      for (const stick of layoutSticks(n, W, H)) {
        expect(stick.x - stick.width / 2).toBeGreaterThanOrEqual(left - EPS);
        expect(stick.x + stick.width / 2).toBeLessThanOrEqual(right + EPS);
      }
    }
  });

  it("keeps font size at 10px or more for up to 30 names", () => {
    for (const n of [1, 5, 15, 30]) {
      for (const stick of layoutSticks(n, W, H)) {
        expect(stick.fontSize).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it("is deterministic for the same inputs", () => {
    expect(layoutSticks(17, W, H)).toEqual(layoutSticks(17, W, H));
    expect(layoutSticks(1, 500, 700)).toEqual(layoutSticks(1, 500, 700));
    expect(layoutSticks(0, W, H)).toEqual([]);
  });

  it("gives one stick per name, in left-to-right order", () => {
    const sticks = layoutSticks(8, W, H);
    expect(sticks).toHaveLength(8);
    for (let i = 1; i < sticks.length; i++) {
      expect(sticks[i].x).toBeGreaterThan(sticks[i - 1].x);
      expect(sticks[i].angle).toBeGreaterThanOrEqual(sticks[i - 1].angle);
    }
  });

  it("doesn't let same-height label boxes overlap beyond a small tolerance", () => {
    const TOLERANCE = 0.5;
    for (const n of [1, 6, 20, 30, 60]) {
      const sticks = [...layoutSticks(n, W, H)].sort((a, b) => a.x - b.x);
      for (let i = 1; i < sticks.length; i++) {
        const prevRight = sticks[i - 1].x + sticks[i - 1].width / 2;
        const curLeft = sticks[i].x - sticks[i].width / 2;
        expect(curLeft).toBeGreaterThanOrEqual(prevRight - TOLERANCE);
      }
    }
  });
});
