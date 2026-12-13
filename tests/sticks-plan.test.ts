import { describe, expect, it } from "vitest";
import { planStickRace, type StickPlan } from "../src/sticks/plan";
import { seededRng } from "../src/random";

const COUNTS = [1, 2, 3, 8, 30, 60];
const ENDINGS = ["natural", "dramatic"] as const;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const DURATION = 6;

function countLeadChanges(plan: StickPlan, samples = 400): number {
  let changes = 0;
  let prev = plan.leaderAt(0);
  for (let k = 1; k <= samples; k++) {
    const t = (k / samples) * plan.duration;
    const cur = plan.leaderAt(t);
    if (cur !== prev) changes++;
    prev = cur;
  }
  return changes;
}

function maxVelocity(plan: StickPlan, count: number, samples = 2000): number {
  const dt = plan.duration / samples;
  let max = 0;
  for (let i = 0; i < count; i++) {
    let prev = plan.heightAt(i, 0);
    for (let k = 1; k <= samples; k++) {
      const t = k * dt;
      const h = plan.heightAt(i, t);
      const v = Math.abs(h - prev) / dt;
      if (v > max) max = v;
      prev = h;
    }
  }
  return max;
}

describe("planStickRace", () => {
  it("puts the winner first in `order`, and `order` is a permutation of 0..count-1", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          expect(plan.order[0]).toBe(winner);
          expect([...plan.order].sort((a, b) => a - b)).toEqual(
            Array.from({ length: count }, (_, i) => i),
          );
        }
      }
    }
  });

  it("keeps all heights in [0, 0.97] before the last 10%, and only the winner exceeds 1, only in the last 10%", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          const tailStart = plan.duration * 0.9;
          const samples = 60;
          for (let k = 0; k <= samples; k++) {
            const t = (k / samples) * plan.duration;
            for (let i = 0; i < count; i++) {
              const h = plan.heightAt(i, t);
              if (t < tailStart - 1e-6) {
                expect(h).toBeLessThanOrEqual(0.97 + 1e-9);
                expect(h).toBeGreaterThanOrEqual(-1e-9);
              } else if (i !== winner) {
                expect(h).toBeLessThanOrEqual(0.97 + 1e-9);
              }
            }
          }
          // The winner crosses 1 only within the finish window, and does reach it by the end.
          expect(plan.heightAt(winner, tailStart)).toBeLessThanOrEqual(0.97 + 1e-9);
          expect(plan.heightAt(winner, plan.duration)).toBeGreaterThan(1);
        }
      }
    }
  });

  it("never teleports: per-stick height velocity stays bounded", () => {
    for (const count of [1, 3, 8, 30, 60]) {
      for (const ending of ENDINGS) {
        for (const duration of [2, 6, 30]) {
          const winner = 0;
          const plan = planStickRace({ count, winner, duration, ending, rng: seededRng(99) });
          expect(maxVelocity(plan, count)).toBeLessThan(8);
        }
      }
    }
  });

  it("has at least the minimum number of lead changes when count >= 3", () => {
    for (const count of [3, 8, 30, 60]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const natural = planStickRace({ count, winner, duration: DURATION, ending: "natural", rng: seededRng(seed) });
        expect(countLeadChanges(natural)).toBeGreaterThanOrEqual(2);

        const dramatic = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        expect(countLeadChanges(dramatic)).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it("never lets the winner lead the entire race (count >= 2)", () => {
    for (const count of [2, 3, 8, 30, 60]) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          let winnerAlwaysLeads = true;
          for (let k = 0; k <= 100; k++) {
            const t = (k / 100) * plan.duration;
            if (plan.leaderAt(t) !== winner) {
              winnerAlwaysLeads = false;
              break;
            }
          }
          expect(winnerAlwaysLeads).toBe(false);
        }
      }
    }
  });

  it("gives the winner a dramatic comeback: outside the top 2 at some point in the middle third", () => {
    for (const count of [3, 8, 30, 60]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const plan = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        const third = plan.duration / 3;
        let sawComeback = false;
        for (let k = 0; k <= 60; k++) {
          const t = third + (k / 60) * third;
          const winnerHeight = plan.heightAt(winner, t);
          let above = 0;
          for (let i = 0; i < count; i++) {
            if (i !== winner && plan.heightAt(i, t) > winnerHeight) above++;
          }
          if (above >= 2) {
            sawComeback = true;
            break;
          }
        }
        expect(sawComeback).toBe(true);
      }
    }
  });

  it("finishes close in dramatic mode: the runner-up ends at 0.85 or higher", () => {
    for (const count of [2, 3, 8, 30, 60]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const plan = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        const runnerUp = plan.order[1];
        expect(plan.heightAt(runnerUp, plan.duration)).toBeGreaterThanOrEqual(0.85 - 1e-9);
      }
    }
  });

  it("order matches the actual ranking by final height", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          const finals = plan.order.map((i) => plan.heightAt(i, plan.duration));
          for (let i = 1; i < finals.length; i++) {
            expect(finals[i]).toBeLessThan(finals[i - 1]);
          }
        }
      }
    }
  });

  it("is deterministic for a given seed", () => {
    for (const count of [1, 2, 3, 8]) {
      for (const ending of ENDINGS) {
        const a = planStickRace({ count, winner: 0, duration: DURATION, ending, rng: seededRng(42) });
        const b = planStickRace({ count, winner: 0, duration: DURATION, ending, rng: seededRng(42) });
        expect(a.order).toEqual(b.order);
        for (let k = 0; k <= 20; k++) {
          const t = (k / 20) * DURATION;
          for (let i = 0; i < count; i++) {
            expect(a.heightAt(i, t)).toBe(b.heightAt(i, t));
          }
          expect(a.shakeAt(t)).toBe(b.shakeAt(t));
          expect(a.leaderAt(t)).toBe(b.leaderAt(t));
        }
      }
    }
  });

  it("count 1: the single stick simply rises and falls out", () => {
    for (const ending of ENDINGS) {
      for (const seed of SEEDS) {
        const plan = planStickRace({ count: 1, winner: 0, duration: DURATION, ending, rng: seededRng(seed) });
        expect(plan.order).toEqual([0]);
        expect(plan.leaderAt(DURATION / 2)).toBe(0);
        expect(plan.heightAt(0, plan.duration)).toBeGreaterThan(1);
        let prev = plan.heightAt(0, 0);
        for (let k = 1; k <= 60; k++) {
          const t = (k / 60) * plan.duration;
          const h = plan.heightAt(0, t);
          expect(h).toBeGreaterThanOrEqual(prev - 1e-9);
          prev = h;
        }
      }
    }
  });

  it("count 2 still looks like a contest: the other stick leads before the winner takes it", () => {
    for (const ending of ENDINGS) {
      for (const seed of SEEDS) {
        const plan = planStickRace({ count: 2, winner: 0, duration: DURATION, ending, rng: seededRng(seed) });
        expect(plan.leaderAt(plan.duration * 0.25)).toBe(1);
        expect(plan.leaderAt(plan.duration)).toBe(0);
      }
    }
  });

  it("shakeAt rises through the climax and stays in [0, 1]", () => {
    for (const seed of SEEDS) {
      const plan = planStickRace({ count: 8, winner: 0, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
      let prev = -1;
      for (let k = 0; k <= 100; k++) {
        const t = (k / 100) * plan.duration;
        const s = plan.shakeAt(t);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
        if (t >= plan.duration * 0.75) {
          expect(s).toBeGreaterThanOrEqual(prev - 1e-9);
        }
        prev = s;
      }
    }
  });

  it("is fair: over many seeds with a fixed winner, every other stick finishes 2nd roughly evenly", () => {
    const count = 6;
    const winner = 0;
    const draws = 1200;
    const secondPlaceCounts = new Array(count).fill(0);
    for (let seed = 0; seed < draws; seed++) {
      const plan = planStickRace({ count, winner, duration: DURATION, ending: "natural", rng: seededRng(seed * 7919 + 1) });
      secondPlaceCounts[plan.order[1]]++;
    }
    const others = count - 1;
    const expected = draws / others;
    for (let i = 0; i < count; i++) {
      if (i === winner) {
        expect(secondPlaceCounts[i]).toBe(0);
        continue;
      }
      expect(secondPlaceCounts[i]).toBeGreaterThan(expected * 0.6);
      expect(secondPlaceCounts[i]).toBeLessThan(expected * 1.4);
    }
  });
});
