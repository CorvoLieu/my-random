/**
 * Pure choreography for the Xin xăm stick race. The winner is decided elsewhere (the fair crypto
 * draw); this module only plans how every stick moves over time to arrive there with a good show:
 * a calm start, a jostling build-up, a climax with lead changes, a three-way showdown where three
 * sticks teeter at the brim together, and the winner popping out of the cup at the very end. No DOM, no canvas, no wall-clock — `rng` drives only the choreography.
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
  /** The final stretch starts: these sticks (2 or 3, in index order) climb to the brim together. */
  | { type: "showdown"; t: number; sticks: number[] }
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

// Showdown: over the last stretch, three finalists (the winner and the next two in `order`) climb
// to the brim and teeter there, taking turns on top, while the rest of the cup sinks back. Only in
// the final TAIL_FRACTION does the winner break free.
const SHOWDOWN_FRACTION = 0.3; // starts this share of the race before the end
const SHOWDOWN_BRIM = 0.9; // the height they teeter around
const SHOWDOWN_WOBBLE = 0.045; // how far above/below the brim height they rock (stays under MAX_HEIGHT)
const SHOWDOWN_HZ = 0.9; // rocking cycles per second
const SHOWDOWN_RISE_FRACTION = 0.3; // share of the showdown spent climbing up to the brim
const SHOWDOWN_MIN_RISE = 0.3; // seconds; keeps the climb from snapping in short races
const SHOWDOWN_CROWD_GAP = 0.04; // the rest of the cup sinks to just above its final height
const SHOWDOWN_MIN_LENGTH = 0.3; // seconds of showdown kept before the tail, even after a double fall

const LEAD_CHANGE_SAMPLES = 500;

/** Seconds for the cup to go from still to its starting shake force. */
const SHAKE_WIND_UP = 0.5;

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
    // The two losing finalists end only a whisker apart, just under the rim.
    const runnerUpFinal = ending === "dramatic" ? 0.88 + rng() * 0.07 : 0.75 + rng() * 0.15;
    finalHeights[others[0]] = runnerUpFinal;
    let top = Math.max(0.1, runnerUpFinal - 0.08);
    let restFrom = 1;
    if (others.length > 1) {
      const thirdFinal = runnerUpFinal - (0.03 + rng() * 0.05);
      finalHeights[others[1]] = thirdFinal;
      top = Math.max(0.1, thirdFinal - 0.1);
      restFrom = 2;
    }

    const restCount = others.length - restFrom;
    if (restCount > 0) {
      const floor = 0.03;
      const span = Math.max(0, top - floor);
      const gap = span / restCount;
      const jitterAmp = gap * 0.2;
      for (let j = 0; j < restCount; j++) {
        const base = top - gap * j;
        const jitter = (rng() - 0.5) * 2 * jitterAmp;
        finalHeights[others[j + restFrom]] = clamp(base + jitter, floor * 0.5, top);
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
    // Prefer to be over before the showdown starts; a short race may not have room for that, and
    // then the showdown waits for the cup instead (see showStart).
    const beforeShowdown = Math.max(t1Min, duration * (1 - SHOWDOWN_FRACTION) - extra);
    const t1Max = Math.min(
      duration * DOUBLE_FALL_WINDOW_HI_FRACTION,
      tailStart - DOUBLE_FALL_MARGIN - extra,
      beforeShowdown,
    );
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

  // --- showdown: the winner and the next two in `order` fight it out at the brim ---
  const finalists = count >= 2 ? [winner, ...others.slice(0, 2)] : [];
  const finalistSlot = new Array<number>(count).fill(-1);
  finalists.forEach((stick, slot) => (finalistSlot[stick] = slot));
  // Evenly staggered rocking, so the finalists take turns on top; who starts on top is random.
  const showdownPhase0 = rng() * Math.PI * 2;
  // After a double fall, the showdown waits for the cup to settle, but always keeps a short stretch.
  const showStart = Math.min(
    Math.max(duration * (1 - SHOWDOWN_FRACTION), doubleFall ? doubleFall.blendEnd : 0),
    Math.max(0, tailStart - SHOWDOWN_MIN_LENGTH),
  );
  const showRise = Math.max(SHOWDOWN_MIN_RISE, (duration - showStart) * SHOWDOWN_RISE_FRACTION);

  function teeterAt(slot: number, t: number): number {
    const s = t - showStart;
    const phase = showdownPhase0 + (slot * Math.PI * 2) / finalists.length;
    // The rocking grows as the showdown goes on.
    const grow = 0.5 + 0.5 * smoothstep(s / Math.max(1e-6, tailStart - showStart));
    return SHOWDOWN_BRIM + SHOWDOWN_WOBBLE * grow * Math.sin(Math.PI * 2 * SHOWDOWN_HZ * s + phase);
  }

  /** A stick's height before the finish: the race, reshaped into the showdown near the end. */
  function preTailHeight(i: number, t: number): number {
    const raw = rawHeight(i, t);
    if (finalists.length < 2 || t <= showStart) return raw;
    const u = smoothstep((t - showStart) / showRise);
    const slot = finalistSlot[i];
    if (slot >= 0) return raw + (teeterAt(slot, t) - raw) * u;
    return raw - u * Math.max(0, raw - (finalHeights[i] + SHOWDOWN_CROWD_GAP));
  }

  function baseHeightAt(i: number, t: number): number {
    const tt = clamp(t, 0, duration);
    if (i === winner && tt >= tailStart) {
      const start = preTailHeight(winner, tailStart);
      const u = (tt - tailStart) / (duration - tailStart || 1);
      return start + (finishHeight - start) * smoothstep(u);
    }
    const raw = preTailHeight(i, tt);
    if (tt >= tailStart) {
      const u = (tt - tailStart) / (duration - tailStart || 1);
      const final = finalHeights[i];
      return raw + (final - raw) * smoothstep(u);
    }
    return raw;
  }

  /** Shake force: firm from the start (after a half-second wind-up), building through the race
   *  and up to full force across the climax. */
  function baseShakeAt(t: number): number {
    const p = clamp(t / duration, 0, 1);
    const windUp = smoothstep(t / SHAKE_WIND_UP);
    if (p < 0.75) return clamp((0.45 + 0.2 * (p / 0.75)) * windUp, 0, 1);
    return clamp((0.65 + 0.35 * ((p - 0.75) / 0.25)) * windUp, 0, 1);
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
    const halfWidth = clamp(duration * NEAR_MISS_HALF_WIDTH_FRACTION, 0.3, 1.2);
    // Each near miss is over before the showdown starts, so the last stretch belongs to the finalists.
    const windowHi = Math.max(
      windowLo,
      Math.min(tailStart - NEAR_MISS_WINDOW_END_MARGIN, finalists.length >= 2 ? showStart - halfWidth : Infinity),
    );
    const usedSticks = new Set<number>();
    for (let n = 0; n < nearMissCount; n++) {
      if (windowHi - windowLo < 1e-6) break;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidates = others.filter((s) => !usedSticks.has(s));
        if (candidates.length === 0) break;
        const stick = candidates[pickIndex(candidates.length, rng)];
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
    // One of the losing finalists makes a lunge for the rim just before the winner breaks free.
    const losers = finalists.length > 1 ? finalists.slice(1) : others;
    const stick = losers[pickIndex(losers.length, rng)];
    const amplitude = clamp(FAKE_OUT_TARGET - baseHeightAt(stick, center), 0.02, 0.4);
    fakeOut = { stick, center, halfWidth, amplitude };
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
  if (finalists.length >= 2) {
    events.push({ type: "showdown", t: showStart, sticks: [...finalists].sort((a, b) => a - b) });
  }
  if (doubleFall) {
    events.push({ type: "doubleFall", t: doubleFall.t1, sticks: [doubleFall.a, doubleFall.b] });
    events.push({ type: "reshake", t: doubleFall.pauseEnd });
  }
  events.push({ type: "finish", t: duration, stick: winner });
  events.sort((e1, e2) => e1.t - e2.t);

  return { duration, winner, order, events, heightAt, shakeAt, leaderAt, pausedAt };
}
