import { describe, expect, it } from "vitest";
import { mapRaceTime } from "../src/sticks/run";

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
