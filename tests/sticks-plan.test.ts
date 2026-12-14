import { describe, expect, it } from "vitest";
import { planStickRace, type StickEvent, type StickPlan } from "../src/sticks/plan";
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

  it("keeps all heights in [0, 0.97] before the last 10%, and only the winner exceeds 1 outside a doubleFall window", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          const tailStart = plan.duration * 0.9;
          const fall = plan.events.find((e): e is Extract<StickEvent, { type: "doubleFall" }> => e.type === "doubleFall");
          const reshake = plan.events.find((e) => e.type === "reshake");
          // The doubleFall choreography rises and falls around the recorded events; give it a
          // generous margin on both sides rather than hard-coding the internal beat durations.
          const windowLo = fall ? fall.t - 1 : Infinity;
          const windowHi = fall && reshake ? reshake.t + 1 : -Infinity;
          const doubleFallSticks: number[] = fall ? fall.sticks : [];
          const samples = 60;
          for (let k = 0; k <= samples; k++) {
            const t = (k / samples) * plan.duration;
            const inDoubleFallWindow = t >= windowLo && t <= windowHi;
            for (let i = 0; i < count; i++) {
              if (inDoubleFallWindow && doubleFallSticks.includes(i)) continue;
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
        expect(a.events).toEqual(b.events);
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

  it("shakeAt rises through the climax and stays in [0, 1], except dropping to 0 during a doubleFall pause", () => {
    for (const seed of SEEDS) {
      const plan = planStickRace({ count: 8, winner: 0, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
      let prev = -1;
      let prevPaused = false;
      for (let k = 0; k <= 100; k++) {
        const t = (k / 100) * plan.duration;
        const s = plan.shakeAt(t);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1);
        const paused = plan.pausedAt(t);
        if (paused) expect(s).toBe(0);
        if (t >= plan.duration * 0.75 && !paused && !prevPaused) {
          expect(s).toBeGreaterThanOrEqual(prev - 1e-9);
        }
        prev = s;
        prevPaused = paused;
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

describe("planStickRace events", () => {
  it("every event references a stick index within range", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          for (const e of plan.events) {
            if (e.type === "nearMiss" || e.type === "fakeOut" || e.type === "finish") {
              expect(e.stick).toBeGreaterThanOrEqual(0);
              expect(e.stick).toBeLessThan(count);
            } else if (e.type === "leadChange") {
              expect(e.from).toBeGreaterThanOrEqual(0);
              expect(e.from).toBeLessThan(count);
              expect(e.to).toBeGreaterThanOrEqual(0);
              expect(e.to).toBeLessThan(count);
            } else if (e.type === "doubleFall") {
              for (const s of e.sticks) {
                expect(s).toBeGreaterThanOrEqual(0);
                expect(s).toBeLessThan(count);
              }
            }
          }
        }
      }
    }
  });

  it("events are sorted by time, and finish is last at t = duration", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          for (let i = 1; i < plan.events.length; i++) {
            expect(plan.events[i].t).toBeGreaterThanOrEqual(plan.events[i - 1].t);
          }
          const last = plan.events[plan.events.length - 1];
          expect(last).toEqual({ type: "finish", t: plan.duration, stick: winner });
        }
      }
    }
  });

  it("nearMiss events land before the last 10% of the race, never on the winner", () => {
    for (const count of [3, 8, 30, 60]) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          for (const e of plan.events) {
            if (e.type !== "nearMiss") continue;
            expect(e.stick).not.toBe(winner);
            expect(e.t).toBeGreaterThan(0);
            expect(e.t).toBeLessThan(plan.duration * 0.9);
          }
        }
      }
    }
  });

  it("fakeOut events land in the final 15%, never on the winner, dramatic only", () => {
    for (const count of [3, 8, 30, 60]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const natural = planStickRace({ count, winner, duration: DURATION, ending: "natural", rng: seededRng(seed) });
        expect(natural.events.some((e) => e.type === "fakeOut")).toBe(false);

        const dramatic = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        for (const e of dramatic.events) {
          if (e.type !== "fakeOut") continue;
          expect(e.stick).not.toBe(winner);
          expect(e.t).toBeGreaterThanOrEqual(dramatic.duration * 0.85 - 1e-6);
          expect(e.t).toBeLessThan(dramatic.duration);
        }
      }
    }
  });

  it("doubleFall lands between 55% and 80% of the duration, count >= 3, dramatic only, and is followed by a reshake", () => {
    for (const count of [3, 8, 30, 60]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const natural = planStickRace({ count, winner, duration: DURATION, ending: "natural", rng: seededRng(seed) });
        expect(natural.events.some((e) => e.type === "doubleFall")).toBe(false);
        expect(natural.events.some((e) => e.type === "reshake")).toBe(false);

        const dramatic = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        const fall = dramatic.events.find((e) => e.type === "doubleFall");
        const reshake = dramatic.events.find((e) => e.type === "reshake");
        if (!fall) {
          expect(reshake).toBeUndefined();
          continue;
        }
        expect(reshake).toBeDefined();
        expect(fall.t).toBeGreaterThanOrEqual(dramatic.duration * 0.55 - 1e-6);
        expect(fall.t).toBeLessThanOrEqual(dramatic.duration * 0.8 + 1e-6);
        expect(reshake!.t).toBeGreaterThan(fall.t);
      }
    }
  });

  it("count 1 or 2 never has a doubleFall (fewer than 3 sticks)", () => {
    for (const count of [1, 2]) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const plan = planStickRace({ count, winner: 0, duration: DURATION, ending, rng: seededRng(seed) });
          expect(plan.events.some((e) => e.type === "doubleFall")).toBe(false);
        }
      }
    }
  });

  it("nothing in the cup moves while it is paused for a doubleFall", () => {
    let checked = 0;
    for (const count of [3, 8, 30]) {
      for (let seed = 1; seed <= 40; seed++) {
        const plan = planStickRace({ count, winner: seed % count, duration: 10, ending: "dramatic", rng: seededRng(seed) });
        const fall = plan.events.find((e) => e.type === "doubleFall");
        const reshake = plan.events.find((e) => e.type === "reshake");
        if (!fall || !reshake) continue;
        checked++;
        for (let i = 0; i < count; i++) {
          const atStop = plan.heightAt(i, fall.t);
          for (let k = 1; k <= 10; k++) {
            const t = fall.t + ((reshake.t - fall.t) * k) / 11;
            expect(plan.heightAt(i, t)).toBeCloseTo(atStop, 9);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("pausedAt is true only between the doubleFall and reshake events", () => {
    for (const count of [3, 8, 30, 60]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const plan = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        const fall = plan.events.find((e) => e.type === "doubleFall");
        const reshake = plan.events.find((e) => e.type === "reshake");
        for (let k = 0; k <= 200; k++) {
          const t = (k / 200) * plan.duration;
          const paused = plan.pausedAt(t);
          if (!fall || !reshake) {
            expect(paused).toBe(false);
          } else if (paused) {
            expect(t).toBeGreaterThanOrEqual(fall.t - 1e-9);
            expect(t).toBeLessThan(reshake.t + 1e-9);
          }
        }
      }
    }
  });

  it("frequencies roughly match spec over many seeds (loose bounds)", () => {
    const count = 8;
    const winner = 0;
    const draws = 400;
    let naturalNearMiss = 0;
    let dramaticNearMiss = 0;
    let dramaticFakeOut = 0;
    let dramaticDoubleFall = 0;
    for (let seed = 0; seed < draws; seed++) {
      const rngSeed = seed * 7919 + 1;
      const natural = planStickRace({ count, winner, duration: DURATION, ending: "natural", rng: seededRng(rngSeed) });
      if (natural.events.some((e) => e.type === "nearMiss")) naturalNearMiss++;
      expect(natural.events.some((e) => e.type === "fakeOut")).toBe(false);
      expect(natural.events.some((e) => e.type === "doubleFall")).toBe(false);

      const dramatic = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(rngSeed) });
      if (dramatic.events.some((e) => e.type === "nearMiss")) dramaticNearMiss++;
      if (dramatic.events.some((e) => e.type === "fakeOut")) dramaticFakeOut++;
      if (dramatic.events.some((e) => e.type === "doubleFall")) dramaticDoubleFall++;
    }
    // Natural: 0-1 near misses, roughly a coin flip on whether one happens.
    expect(naturalNearMiss).toBeGreaterThan(draws * 0.25);
    expect(naturalNearMiss).toBeLessThan(draws * 0.75);
    // Dramatic: 1-3 near misses are attempted almost every race.
    expect(dramaticNearMiss).toBeGreaterThan(draws * 0.8);
    // Dramatic: fake-out ~60% of races.
    expect(dramaticFakeOut).toBeGreaterThan(draws * 0.4);
    expect(dramaticFakeOut).toBeLessThan(draws * 0.8);
    // Dramatic: double fall ~35% of races, subject to timing feasibility.
    expect(dramaticDoubleFall).toBeGreaterThan(draws * 0.15);
    expect(dramaticDoubleFall).toBeLessThan(draws * 0.55);
  });

  it("stages a showdown between the winner and the next two finishers (count >= 2 only)", () => {
    for (const count of COUNTS) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: DURATION, ending, rng: seededRng(seed) });
          const showdowns = plan.events.filter((e) => e.type === "showdown");
          if (count === 1) {
            expect(showdowns).toHaveLength(0);
            continue;
          }
          expect(showdowns).toHaveLength(1);
          const e = showdowns[0] as Extract<StickEvent, { type: "showdown" }>;
          const expected = plan.order.slice(0, Math.min(3, count)).sort((a, b) => a - b);
          expect(e.sticks).toEqual(expected);
          expect(e.t).toBeGreaterThan(0);
          expect(e.t).toBeLessThan(plan.duration * 0.9);
        }
      }
    }
  });

  it("in the showdown the finalists teeter at the brim, above everyone else, and take turns on top", () => {
    const duration = 12;
    for (const count of [3, 8, 30, 60]) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration, ending, rng: seededRng(seed) });
          const show = plan.events.find((e) => e.type === "showdown") as Extract<StickEvent, { type: "showdown" }>;
          const finalists = new Set(show.sticks);
          const tailStart = duration * 0.9;
          // Once they've climbed up (the first 30% of the showdown), until the winner breaks free.
          const from = show.t + (duration - show.t) * 0.3;
          const leaders = new Set<number>();
          const samples = 80;
          for (let k = 0; k <= samples; k++) {
            const t = from + ((tailStart - from) * k) / samples;
            let lowestFinalist = Infinity;
            let highestOther = -Infinity;
            for (let i = 0; i < count; i++) {
              const h = plan.heightAt(i, t);
              if (finalists.has(i)) {
                expect(h).toBeGreaterThanOrEqual(0.84);
                expect(h).toBeLessThanOrEqual(0.97 + 1e-9);
                lowestFinalist = Math.min(lowestFinalist, h);
              } else {
                highestOther = Math.max(highestOther, h);
              }
            }
            expect(lowestFinalist).toBeGreaterThan(highestOther);
            leaders.add(plan.leaderAt(t));
          }
          expect(leaders.size).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it("the fake-out, when there is one, is a losing finalist lunging for the rim", () => {
    for (const count of [3, 8, 30]) {
      for (const seed of SEEDS) {
        const winner = seed % count;
        const plan = planStickRace({ count, winner, duration: DURATION, ending: "dramatic", rng: seededRng(seed) });
        const fake = plan.events.find((e) => e.type === "fakeOut");
        if (fake && fake.type === "fakeOut") expect([plan.order[1], plan.order[2]]).toContain(fake.stick);
      }
    }
  });

  it("near misses are over before the showdown starts", () => {
    for (const count of [3, 8, 30]) {
      for (const ending of ENDINGS) {
        for (const seed of SEEDS) {
          const winner = seed % count;
          const plan = planStickRace({ count, winner, duration: 12, ending, rng: seededRng(seed) });
          const show = plan.events.find((e) => e.type === "showdown")!;
          for (const e of plan.events) if (e.type === "nearMiss") expect(e.t).toBeLessThan(show.t);
        }
      }
    }
  });
});

describe("planStickRace beyond 60 entries", () => {
  it("keeps the drawn winner and gives every stick a finite height", () => {
    const count = 80;
    for (const winner of [0, 59, 70, 79]) {
      const plan = planStickRace({ count, winner, duration: 8, ending: "dramatic", rng: seededRng(winner + 1) });
      expect(plan.winner).toBe(winner);
      expect(plan.order[0]).toBe(winner);
      expect([...plan.order].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
      for (const t of [0, 2, 4, 6, 8]) {
        for (let i = 0; i < count; i++) expect(Number.isFinite(plan.heightAt(i, t))).toBe(true);
      }
      expect(plan.leaderAt(8)).toBe(winner);
    }
  });
});
