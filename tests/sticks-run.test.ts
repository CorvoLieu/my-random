import { describe, expect, it } from "vitest";
import { mapRaceTime } from "../src/sticks/run";
import { createRaceClock, fastSpeed } from "../src/sticks/timing";
import { planStickRace } from "../src/sticks/plan";
import { seededRng } from "../src/random";

const DURATIONS = [0.5, 1, 2, 3, 5, 6, 10, 20, 30];

describe("mapRaceTime", () => {
  it("starts at 0 and ends exactly at duration", () => {
    for (const duration of DURATIONS) {
      expect(mapRaceTime(0, duration)).toBe(0);
      expect(mapRaceTime(duration, duration)).toBe(duration);
    }
  });

  it("is monotonic non-decreasing in wall time", () => {
    const samples = 500;
    for (const duration of DURATIONS) {
      let prev = -Infinity;
      for (let k = 0; k <= samples; k++) {
        const wall = (k / samples) * duration;
        const planT = mapRaceTime(wall, duration);
        expect(planT).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = planT;
      }
    }
  });

  it("stays within [0, duration] even outside that range", () => {
    for (const duration of DURATIONS) {
      expect(mapRaceTime(-5, duration)).toBe(0);
      expect(mapRaceTime(duration + 5, duration)).toBe(duration);
    }
  });

  it("slows down near the end relative to the middle (climax is stretched in wall time)", () => {
    const duration = 10;
    const dt = 0.001;
    const speedAt = (wall: number) =>
      (mapRaceTime(wall + dt, duration) - mapRaceTime(wall, duration)) / dt;
    const midSpeed = speedAt(duration / 2);
    const endSpeed = speedAt(duration - dt * 2);
    expect(endSpeed).toBeLessThan(midSpeed);
  });
});

describe("fastSpeed", () => {
  it("matches the slope of mapRaceTime before the slow-motion window", () => {
    for (const duration of [5, 6, 12, 30]) {
      const k = fastSpeed(duration);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(mapRaceTime(1, duration)).toBeCloseTo(k, 6);
    }
  });
});

describe("createRaceClock", () => {
  it("matches mapRaceTime when nothing is paused", () => {
    const clock = createRaceClock(6, () => false);
    let wall = 0;
    for (let i = 0; i < 100; i++) {
      wall += 0.05;
      expect(clock.advance(0.05)).toBeCloseTo(mapRaceTime(wall, 6), 9);
    }
  });

  it("plays a double-fall pause in real time, including at the default 6 s", () => {
    for (const duration of [6, 8, 12]) {
      let checked = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const plan = planStickRace({ count: 8, winner: 0, duration, ending: "dramatic", rng: seededRng(seed) });
        const fall = plan.events.find((e) => e.type === "doubleFall");
        const reshake = plan.events.find((e) => e.type === "reshake");
        if (!fall || !reshake) continue;
        checked++;
        const clock = createRaceClock(duration, (t) => plan.pausedAt(t));
        const dt = 1 / 240;
        let pausedWall = 0;
        let planT = 0;
        while (planT < duration) {
          const paused = plan.pausedAt(planT);
          planT = clock.advance(dt);
          if (paused) pausedWall += dt;
        }
        expect(pausedWall).toBeCloseTo(reshake.t - fall.t, 1);
      }
      expect(checked).toBeGreaterThan(0);
    }
  });
});
