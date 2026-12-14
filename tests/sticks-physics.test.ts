import { describe, expect, it } from "vitest";
import { seededRng } from "../src/random";
import { createStickPhysics, stickBodies, type StickBodies } from "../src/sticks/physics";
import { knockVolume, KNOCK_THRESHOLD } from "../src/sticks/sfx";

const W = 300;
const H = 420;
const FRAME = 1 / 60;
const EPS = 1e-6;

function bodiesFor(count: number, height = 0.5): StickBodies {
  const b = stickBodies(count, W, H);
  for (let i = 0; i < count; i++) b.reach[i] = height * b.cup.depth;
  return b;
}

type Physics = ReturnType<typeof createStickPhysics>;

/** Runs `seconds` of 60 fps frames from `start`; calls `check` after each, returns the summed hits. */
function run(physics: Physics, bodies: StickBodies, seconds: number, shake: number, start = 0, check?: (t: number) => void): number {
  let hits = 0;
  const frames = Math.round(seconds / FRAME);
  for (let f = 1; f <= frames; f++) {
    const t = start + f * FRAME;
    hits += physics.step(FRAME, t, shake, bodies);
    check?.(t);
  }
  return hits;
}

/** Where each stick's two ends are, from the physics output. */
function ends(physics: Physics, b: StickBodies, i: number) {
  const mouth = b.restX[i] + physics.slide[i];
  const restAngle = Math.atan((b.restX[i] - b.restFloorX[i]) / b.cup.depth);
  const floor = mouth - b.cup.depth * Math.tan(restAngle + physics.lean[i]);
  return { mouth, floor };
}

describe("stickBodies", () => {
  it("rests every stick inside the cup, in order, without overlapping at the mouth", () => {
    for (const count of [1, 2, 8, 30, 60]) {
      const b = stickBodies(count, W, H);
      for (let i = 0; i < count; i++) {
        expect(Math.abs(b.restX[i]) + b.width[i] / 2).toBeLessThanOrEqual(b.cup.mouthHalf + EPS);
        expect(Math.abs(b.restFloorX[i]) + b.width[i] / 2).toBeLessThanOrEqual(b.cup.floorHalf + EPS);
        if (i > 0) {
          expect(b.restX[i] - b.restX[i - 1]).toBeGreaterThanOrEqual((b.width[i] + b.width[i - 1]) / 2 - EPS);
          expect(b.restFloorX[i]).toBeGreaterThan(b.restFloorX[i - 1]);
        }
      }
    }
  });
});

describe("stick physics", () => {
  it("stays still with no shake", () => {
    const b = bodiesFor(8);
    const physics = createStickPhysics(8, seededRng(1));
    expect(run(physics, b, 2, 0)).toBe(0);
    for (let i = 0; i < 8; i++) {
      expect(physics.slide[i]).toBeCloseTo(0, 9);
      expect(physics.lean[i]).toBeCloseTo(0, 9);
    }
  });

  it("throws the sticks sideways across the cup, both ways, and they knock", () => {
    const b = bodiesFor(8);
    const physics = createStickPhysics(8, seededRng(2));
    let mostLeft = 0;
    let mostRight = 0;
    const hits = run(physics, b, 3, 1, 0, () => {
      const mean = physics.slide.reduce((a, v) => a + v, 0) / 8;
      mostLeft = Math.min(mostLeft, mean);
      mostRight = Math.max(mostRight, mean);
    });
    // The bundle slides a good way each way (px; the mouth is ~110 px across here)...
    expect(mostLeft).toBeLessThan(-8);
    expect(mostRight).toBeGreaterThan(8);
    expect(hits).toBeGreaterThan(0);
  });

  it("keeps every stick inside the cup wall, in order, without overlapping, all race long", () => {
    for (const count of [2, 5, 12, 30]) {
      for (const height of [0, 0.4, 1]) {
        const b = bodiesFor(count, height);
        const physics = createStickPhysics(count, seededRng(count * 7 + height * 10));
        const totalWidth = Array.from(b.width).reduce((a, v) => a + v, 0);
        const squeeze = Math.min(1, (2 * b.cup.mouthHalf) / totalWidth);
        run(physics, b, 3, 1, 0, () => {
          for (let i = 0; i < count; i++) {
            const { mouth, floor } = ends(physics, b, i);
            expect(Math.abs(mouth) + b.width[i] / 2).toBeLessThanOrEqual(b.cup.mouthHalf + 0.5);
            expect(Math.abs(floor) + b.width[i] / 2).toBeLessThanOrEqual(b.cup.floorHalf + 0.5);
            if (i > 0) {
              const prev = ends(physics, b, i - 1);
              // A hair of give: contacts are solved in a few passes per step, not exactly.
              expect(mouth - prev.mouth).toBeGreaterThanOrEqual(((b.width[i] + b.width[i - 1]) / 2) * squeeze - 1);
              expect(floor).toBeGreaterThan(prev.floor - 1);
            }
          }
        });
      }
    }
  });

  it("settles back to rest once the shaking stops", () => {
    const b = bodiesFor(8);
    const physics = createStickPhysics(8, seededRng(4));
    run(physics, b, 2, 1);
    run(physics, b, 4, 0, 2);
    for (let i = 0; i < 8; i++) {
      expect(Math.abs(physics.slide[i])).toBeLessThan(0.5);
      expect(Math.abs(physics.lean[i])).toBeLessThan(0.005);
    }
  });

  it("is deterministic for the same seed, and reset() puts every stick at rest", () => {
    const b = bodiesFor(10);
    const a = createStickPhysics(10, seededRng(42));
    const c = createStickPhysics(10, seededRng(42));
    expect(run(a, b, 1.5, 0.8)).toBe(run(c, b, 1.5, 0.8));
    expect(Array.from(a.slide)).toEqual(Array.from(c.slide));
    expect(Array.from(a.lean)).toEqual(Array.from(c.lean));
    a.reset();
    for (let i = 0; i < 10; i++) expect(a.slide[i] + a.lean[i]).toBe(0);
  });

  it("ignores empty frames and caps a huge frame gap", () => {
    const b = bodiesFor(5);
    const physics = createStickPhysics(5, seededRng(5));
    expect(physics.step(0, 0, 1, b)).toBe(0);
    expect(physics.step(-1, 0, 1, b)).toBe(0);
    physics.step(10, 10, 1, b); // background tab: capped, not simulated for 10 s
    for (let i = 0; i < 5; i++) expect(Number.isFinite(physics.slide[i] + physics.lean[i])).toBe(true);
  });

  it("handles 0 and 1 stick", () => {
    expect(createStickPhysics(0, seededRng(1)).step(FRAME, FRAME, 1, bodiesFor(0))).toBe(0);
    const b = bodiesFor(1);
    const one = createStickPhysics(1, seededRng(1));
    run(one, b, 1, 1);
    const { mouth } = ends(one, b, 0);
    expect(Math.abs(mouth) + b.width[0] / 2).toBeLessThanOrEqual(b.cup.mouthHalf + 0.5);
  });
});

describe("knockVolume", () => {
  it("is silent below the threshold and grows to full volume", () => {
    expect(knockVolume(0)).toBe(0);
    expect(knockVolume(KNOCK_THRESHOLD * 0.99)).toBe(0);
    expect(knockVolume(NaN)).toBe(0);
    expect(knockVolume(KNOCK_THRESHOLD)).toBeGreaterThan(0);
    expect(knockVolume(2)).toBeLessThan(knockVolume(3));
    expect(knockVolume(100)).toBe(1);
  });
});
