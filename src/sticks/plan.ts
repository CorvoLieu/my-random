/**
 * Pure choreography for the Xin xăm stick race. The winner is decided elsewhere (the fair crypto
 * draw); this module only plans how every stick moves over time to arrive there with a good show:
 * a calm start, a jostling build-up, a climax with lead changes, and the winner popping out of the
 * cup at the very end. No DOM, no canvas, no wall-clock — `rng` drives only the choreography.
 */
import { pickIndex, shuffle, type Rng } from "../random";

export interface StickPlanInput {
  count: number;
  winner: number;
  duration: number;
  ending: "natural" | "dramatic";
  rng: Rng;
}

export interface StickPlan {
  duration: number;
  winner: number;
  order: number[];
  heightAt(i: number, t: number): number;
  shakeAt(t: number): number;
  leaderAt(t: number): number;
}

const MAX_HEIGHT = 0.97;
const TAIL_FRACTION = 0.1; // last 10% of the race: winner ramps past 1, others taper onto their final height

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const smoothstep = (u: number): number => {
  const c = clamp(u, 0, 1);
  return c * c * (3 - 2 * c);
};

/** 1 at x=0, falling smoothly to 0 by |x|=1. */
const raisedCosine = (x: number): number => {
  const c = clamp(Math.abs(x), 0, 1);
  return 0.5 * (1 + Math.cos(Math.PI * c));
};

/** Shared upward drift every stick rides, independent of who's currently leading. */
function tide(p: number): number {
  return 0.1 + 0.45 * p;
}

export function planStickRace(input: StickPlanInput): StickPlan {
  const count = clamp(Math.floor(input.count), 1, 60);
  const duration = Math.max(0.5, input.duration);
  const winner = clamp(Math.floor(input.winner), 0, count - 1);
  const { ending, rng } = input;

  const others: number[] = [];
  for (let i = 0; i < count; i++) if (i !== winner) others.push(i);
  shuffle(others, rng);

  const order = [winner, ...others];

  // --- final heights: this drives `order` and the close-finish feel ---
  const finishHeight = 1.08 + rng() * 0.12;
  const finalHeights = new Array<number>(count).fill(0);
  finalHeights[winner] = finishHeight;

  if (others.length > 0) {
    const runnerUpFinal = ending === "dramatic" ? 0.85 + rng() * 0.1 : 0.5 + rng() * 0.4;
    finalHeights[others[0]] = runnerUpFinal;

    const restCount = others.length - 1;
    if (restCount > 0) {
      const top = Math.max(0.1, runnerUpFinal - 0.08);
      const floor = 0.03;
      const span = Math.max(0, top - floor);
      const gap = span / restCount;
      const jitterAmp = gap * 0.2;
      for (let j = 0; j < restCount; j++) {
        const base = top - gap * j;
        const jitter = (rng() - 0.5) * 2 * jitterAmp;
        finalHeights[others[j + 1]] = clamp(base + jitter, floor * 0.5, top);
      }
    }
  }

  // --- leader schedule: a handful of segments, each with a designated leader, winner last ---
  const minChanges = count >= 3 ? (ending === "dramatic" ? 4 : 2) : others.length > 0 ? 1 : 0;
  const numSegments = minChanges + 1;
  const segLeader = new Array<number>(numSegments).fill(winner);
  if (others.length > 0 && numSegments > 1) {
    const offset = pickIndex(others.length, rng);
    for (let s = 0; s < numSegments - 1; s++) {
      segLeader[s] = others[(s + offset) % others.length];
    }
  }
  const segLen = duration / numSegments;
  const segCenters = segLeader.map((_, s) => (s + 0.5) * segLen);
  const bumpHalfWidth = Math.max(0.05, segLen * 0.6);

  // --- per-stick wander, precomputed once so heightAt stays allocation-free ---
  const freqA = new Array<number>(count);
  const phaseA = new Array<number>(count);
  const freqB = new Array<number>(count);
  const phaseB = new Array<number>(count);
  const twoPiOverDuration = (Math.PI * 2) / duration;
  for (let i = 0; i < count; i++) {
    freqA[i] = (1.2 + rng() * 1.6) * twoPiOverDuration;
    phaseA[i] = rng() * Math.PI * 2;
    freqB[i] = (2.5 + rng() * 2.5) * twoPiOverDuration;
    phaseB[i] = rng() * Math.PI * 2;
  }

  // --- dramatic comeback: the winner dips out of the top two around the midpoint, then recovers ---
  const dramaticDip = ending === "dramatic" && others.length >= 2;
  const dipT = duration / 2;
  const dipHalfWidth = Math.max(0.1, duration / 8);
  const rivalA = dramaticDip ? others[0] : -1;
  const rivalB = dramaticDip ? others[1] : -1;

  const tailStart = duration * (1 - TAIL_FRACTION);

  function favorAt(i: number, t: number): number {
    if (numSegments === 1) return segLeader[0] === i ? 1 : 0;
    let f = 0;
    for (let s = 0; s < numSegments; s++) {
      if (segLeader[s] !== i) continue;
      const v = raisedCosine((t - segCenters[s]) / bumpHalfWidth);
      if (v > f) f = v;
    }
    return f;
  }

  // Nobody to jostle against with a single stick: just a clean rise, no wobble.
  const noiseAmp = count > 1 ? 1 : 0;

  function rawHeight(i: number, t: number): number {
    const p = clamp(t / duration, 0, 1);
    let h =
      tide(p) +
      noiseAmp * (0.05 * Math.sin(freqA[i] * t + phaseA[i]) + 0.03 * Math.sin(freqB[i] * t + phaseB[i])) +
      favorAt(i, t) * (0.25 + 0.35 * p);
    if (dramaticDip) {
      const dip = raisedCosine((t - dipT) / dipHalfWidth);
      if (i === winner) h -= 0.55 * dip;
      else if (i === rivalA || i === rivalB) h += 0.3 * dip;
    }
    return clamp(h, 0, MAX_HEIGHT);
  }

  function heightAt(i: number, t: number): number {
    const tt = clamp(t, 0, duration);
    if (i === winner && tt >= tailStart) {
      const start = rawHeight(winner, tailStart);
      const u = (tt - tailStart) / (duration - tailStart || 1);
      return start + (finishHeight - start) * smoothstep(u);
    }
    const raw = rawHeight(i, tt);
    if (tt >= tailStart) {
      const u = (tt - tailStart) / (duration - tailStart || 1);
      const final = finalHeights[i];
      return raw + (final - raw) * smoothstep(u);
    }
    return raw;
  }

  function shakeAt(t: number): number {
    const p = clamp(t / duration, 0, 1);
    if (p < 0.75) return clamp(0.05 + 0.2 * (p / 0.75), 0, 1);
    return clamp(0.25 + 0.75 * ((p - 0.75) / 0.25), 0, 1);
  }

  function leaderAt(t: number): number {
    let best = 0;
    let bestHeight = heightAt(0, t);
    for (let i = 1; i < count; i++) {
      const h = heightAt(i, t);
      if (h > bestHeight) {
        bestHeight = h;
        best = i;
      }
    }
    return best;
  }

  return { duration, winner, order, heightAt, shakeAt, leaderAt };
}
