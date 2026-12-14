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

export type StickEvent =
  | { type: "leadChange"; t: number; from: number; to: number }
  | { type: "nearMiss"; t: number; stick: number }
  | { type: "fakeOut"; t: number; stick: number }
  | { type: "doubleFall"; t: number; sticks: [number, number] }
  | { type: "reshake"; t: number }
  | { type: "finish"; t: number; stick: number };

export interface StickPlan {
  duration: number;
  winner: number;
  order: number[];
  events: StickEvent[];
  heightAt(i: number, t: number): number;
  shakeAt(t: number): number;
  leaderAt(t: number): number;
  /** True while the cup is frozen mid-doubleFall (shaking has stopped). */
  pausedAt(t: number): boolean;
}

const MAX_HEIGHT = 0.97;
const TAIL_FRACTION = 0.1; // last 10% of the race: winner ramps past 1, others taper onto their final height

// Near-miss: a non-winner climbs to this range and sinks back.
const NEAR_MISS_TARGET_MIN = 0.93;
const NEAR_MISS_TARGET_MAX = 0.97;
const NEAR_MISS_HALF_WIDTH_FRACTION = 0.1;
const NEAR_MISS_MIN_AMPLITUDE = 0.02;
const NEAR_MISS_WINDOW_END_MARGIN = 0.3; // stay clear of tailStart

// Fake-out: dramatic only, a non-winner teases an exit just before the winner's.
const FAKE_OUT_TARGET = 0.96;
const FAKE_OUT_HALF_WIDTH_FRACTION = 0.05;
const FAKE_OUT_WINDOW_LO_FRACTION = 0.85;
const FAKE_OUT_WINDOW_HI_FRACTION = 0.93;

// Double fall: dramatic only, two sticks pop up above 1 together, the cup freezes, then they're
// placed back around 0.3 and shaking resumes. Durations are in seconds (wall-clock choreography
// beats), independent of race length.
const DOUBLE_FALL_RISE = 0.35;
const DOUBLE_FALL_PAUSE = 1.2;
const DOUBLE_FALL_FALL = 0.4;
const DOUBLE_FALL_BLEND = 0.25;
const DOUBLE_FALL_MARGIN = 0.1; // keep clear of tailStart
const DOUBLE_FALL_WINDOW_LO_FRACTION = 0.55;
const DOUBLE_FALL_WINDOW_HI_FRACTION = 0.8;

const LEAD_CHANGE_SAMPLES = 500;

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

  function baseHeightAt(i: number, t: number): number {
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

  function baseShakeAt(t: number): number {
    const p = clamp(t / duration, 0, 1);
    if (p < 0.75) return clamp(0.05 + 0.2 * (p / 0.75), 0, 1);
    return clamp(0.25 + 0.75 * ((p - 0.75) / 0.25), 0, 1);
  }

  // --- suspense events: near-misses, a fake-out, a double fall, all derived from the heights above ---
  interface Bump {
    stick: number;
    center: number;
    halfWidth: number;
    amplitude: number;
  }

  const nearMisses: Bump[] = [];
  if (others.length > 0) {
    const nearMissCount = ending === "dramatic" ? 1 + pickIndex(3, rng) : rng() < 0.5 ? 1 : 0;
    const windowLo = Math.min(duration * 0.2, tailStart);
    const windowHi = Math.max(windowLo, tailStart - NEAR_MISS_WINDOW_END_MARGIN);
    const usedSticks = new Set<number>();
    for (let n = 0; n < nearMissCount; n++) {
      if (windowHi - windowLo < 1e-6) break;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidates = others.filter((s) => !usedSticks.has(s));
        if (candidates.length === 0) break;
        const stick = candidates[pickIndex(candidates.length, rng)];
        const halfWidth = clamp(duration * NEAR_MISS_HALF_WIDTH_FRACTION, 0.3, 1.2);
        const center = windowLo + rng() * (windowHi - windowLo);
        const target = NEAR_MISS_TARGET_MIN + rng() * (NEAR_MISS_TARGET_MAX - NEAR_MISS_TARGET_MIN);
        const amplitude = target - rawHeight(stick, center);
        if (amplitude > NEAR_MISS_MIN_AMPLITUDE) {
          nearMisses.push({ stick, center, halfWidth, amplitude });
          usedSticks.add(stick);
          break;
        }
      }
    }
  }

  let fakeOut: Bump | null = null;
  if (ending === "dramatic" && others.length > 0 && rng() < 0.6) {
    const lo = duration * FAKE_OUT_WINDOW_LO_FRACTION;
    const hi = Math.max(lo, duration * FAKE_OUT_WINDOW_HI_FRACTION);
    const halfWidth = clamp(duration * FAKE_OUT_HALF_WIDTH_FRACTION, 0.2, 0.5);
    const center = lo + rng() * (hi - lo);
    const stick = others[pickIndex(others.length, rng)];
    const amplitude = clamp(FAKE_OUT_TARGET - baseHeightAt(stick, center), 0.02, 0.4);
    fakeOut = { stick, center, halfWidth, amplitude };
  }

  interface DoubleFall {
    a: number;
    b: number;
    t0: number;
    t1: number;
    pauseEnd: number;
    fallEnd: number;
    blendEnd: number;
    riseAmp: [number, number];
    settleAmp: [number, number];
  }

  let doubleFall: DoubleFall | null = null;
  if (ending === "dramatic" && count >= 3 && others.length >= 2 && rng() < 0.35) {
    const extra = DOUBLE_FALL_PAUSE + DOUBLE_FALL_FALL + DOUBLE_FALL_BLEND;
    const t1Min = duration * DOUBLE_FALL_WINDOW_LO_FRACTION;
    const t1Max = Math.min(duration * DOUBLE_FALL_WINDOW_HI_FRACTION, tailStart - DOUBLE_FALL_MARGIN - extra);
    if (t1Max >= t1Min && t1Min - DOUBLE_FALL_RISE >= 0) {
      const t1 = t1Min + rng() * (t1Max - t1Min);
      const includeWinner = rng() < 0.5;
      let a: number;
      let b: number;
      if (includeWinner) {
        a = winner;
        b = others[pickIndex(others.length, rng)];
      } else {
        const idx1 = pickIndex(others.length, rng);
        let idx2 = pickIndex(others.length, rng);
        if (idx2 === idx1) idx2 = (idx2 + 1) % others.length;
        a = others[idx1];
        b = others[idx2];
      }
      const t0 = t1 - DOUBLE_FALL_RISE;
      const pauseEnd = t1 + DOUBLE_FALL_PAUSE;
      const fallEnd = pauseEnd + DOUBLE_FALL_FALL;
      const blendEnd = fallEnd + DOUBLE_FALL_BLEND;
      const peakA = 1.05 + rng() * 0.1;
      const peakB = 1.05 + rng() * 0.1;
      const settleA = 0.28 + rng() * 0.07;
      const settleB = 0.28 + rng() * 0.07;
      doubleFall = {
        a,
        b,
        t0,
        t1,
        pauseEnd,
        fallEnd,
        blendEnd,
        riseAmp: [peakA - rawHeight(a, t1), peakB - rawHeight(b, t1)],
        settleAmp: [settleA - rawHeight(a, fallEnd), settleB - rawHeight(b, fallEnd)],
      };
    }
  }

  function bumpDeltaAt(bumps: readonly Bump[], i: number, t: number): number {
    let delta = 0;
    for (const bump of bumps) {
      if (bump.stick !== i) continue;
      delta += bump.amplitude * raisedCosine((t - bump.center) / bump.halfWidth);
    }
    return delta;
  }

  function doubleFallDeltaAt(i: number, t: number): number {
    if (!doubleFall) return 0;
    const slot = i === doubleFall.a ? 0 : i === doubleFall.b ? 1 : -1;
    if (slot === -1) return 0;
    if (t < doubleFall.t0 || t > doubleFall.blendEnd) return 0;
    const riseAmp = doubleFall.riseAmp[slot];
    const settleAmp = doubleFall.settleAmp[slot];
    if (t <= doubleFall.t1) {
      return smoothstep((t - doubleFall.t0) / DOUBLE_FALL_RISE) * riseAmp;
    }
    if (t <= doubleFall.pauseEnd) {
      return riseAmp;
    }
    if (t <= doubleFall.fallEnd) {
      const u = (t - doubleFall.pauseEnd) / DOUBLE_FALL_FALL;
      return riseAmp + (settleAmp - riseAmp) * smoothstep(u);
    }
    const u = (t - doubleFall.fallEnd) / DOUBLE_FALL_BLEND;
    return settleAmp * (1 - smoothstep(u));
  }

  /** A stick's normal motion: the base race plus any near-miss / fake-out bump. */
  function motionAt(i: number, t: number): number {
    let h = baseHeightAt(i, t) + bumpDeltaAt(nearMisses, i, t);
    if (fakeOut) h += bumpDeltaAt([fakeOut], i, t);
    return h;
  }

  /** While the cup is paused for a double fall nothing in it moves: every stick holds its height
   *  from the moment the cup stopped, then eases back into its normal motion as shaking resumes. */
  function cupMotionAt(i: number, t: number): number {
    if (!doubleFall || t < doubleFall.t1 || t > doubleFall.fallEnd) return motionAt(i, t);
    const frozen = motionAt(i, doubleFall.t1);
    if (t <= doubleFall.pauseEnd) return frozen;
    const u = smoothstep((t - doubleFall.pauseEnd) / DOUBLE_FALL_FALL);
    return frozen + (motionAt(i, t) - frozen) * u;
  }

  function heightAt(i: number, t: number): number {
    const tt = clamp(t, 0, duration);
    const insideDoubleFall =
      !!doubleFall && (i === doubleFall.a || i === doubleFall.b) && tt >= doubleFall.t0 && tt <= doubleFall.blendEnd;
    let h = cupMotionAt(i, tt) + doubleFallDeltaAt(i, tt);
    // Near-miss/fake-out amplitudes are pinned at their bump center; nearby samples can drift a
    // touch past the target due to the underlying wander, so cap non-winners outside a doubleFall.
    if (i !== winner && !insideDoubleFall) h = Math.min(h, MAX_HEIGHT);
    return h;
  }

  function pausedAt(t: number): boolean {
    if (!doubleFall) return false;
    return t >= doubleFall.t1 && t < doubleFall.pauseEnd;
  }

  function shakeAt(t: number): number {
    if (pausedAt(t)) return 0;
    return baseShakeAt(t);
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

  const events: StickEvent[] = [];
  {
    let prevLeader = leaderAt(0);
    for (let k = 1; k <= LEAD_CHANGE_SAMPLES; k++) {
      const t = (k / LEAD_CHANGE_SAMPLES) * duration;
      const cur = leaderAt(t);
      if (cur !== prevLeader) {
        events.push({ type: "leadChange", t, from: prevLeader, to: cur });
        prevLeader = cur;
      }
    }
  }
  for (const bump of nearMisses) {
    events.push({ type: "nearMiss", t: bump.center, stick: bump.stick });
  }
  if (fakeOut) {
    events.push({ type: "fakeOut", t: fakeOut.center, stick: fakeOut.stick });
  }
  if (doubleFall) {
    events.push({ type: "doubleFall", t: doubleFall.t1, sticks: [doubleFall.a, doubleFall.b] });
    events.push({ type: "reshake", t: doubleFall.pauseEnd });
  }
  events.push({ type: "finish", t: duration, stick: winner });
  events.sort((e1, e2) => e1.t - e2.t);

  return { duration, winner, order, events, heightAt, shakeAt, leaderAt, pausedAt };
}
