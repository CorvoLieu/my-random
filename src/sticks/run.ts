/**
 * Runs one Xin xăm stick race end-to-end: the fair winner is drawn first (secureRandom), the
 * show is choreographed by planStickRace around that winner, and this module drives the renderer
 * every animation frame until the winning stick tumbles out. It owns the highlight, the wall-time
 * slow-mo near the end, and the suspense-event banner/ticker; it does not touch
 * WheelState, the URL, or music — the caller (src/app.js) handles those around start/cancel/finish.
 */
import { secureRandom, seededRng, pickIndex } from "../random";
import { planStickRace, type StickEvent } from "./plan";
import { drawSticks, type StickScene } from "./render";
import { createStickPhysics, stickBodies, type StickBodies } from "./physics";
import type { StickSfx } from "./sfx";
import { createRaceClock, mapRaceTime } from "./timing";

export { mapRaceTime };

export interface RunStickRaceOptions {
  canvas: HTMLCanvasElement;
  names: string[];
  duration: number;
  ending: "natural" | "dramatic";
  /** Called for every choreography event as the race crosses it, in addition to the built-in banner/ticker. */
  onEvent?: (event: StickEvent) => void;
  /** Sound effects engine; driven frame-by-frame and on choreography events. Silent race if omitted. */
  sfx?: StickSfx;
  onDone: (winner: number, order: number[]) => void;
}

const CLIMAX_FRACTION = 0.75;
const POPUP_MS = 1400;
const TICKER_MS = 1600;
const TICKER_MIN_GAP_MS = 1500;
const FINISH_FALL_S = 0.9;
/** After landing behind the cup, the winning stick rises to the top of the stage over this long. */
const FINISH_LIFT_S = 0.7;
/** Pause between landing and rising, so the drop still reads as a drop. */
const FINISH_REST_S = 0.25;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const smoothstep = (u: number): number => {
  const c = clamp(u, 0, 1);
  return c * c * (3 - 2 * c);
};

/** 0 outside the climax window, ramping linearly to 1 by the end of the race. Drives the
 *  accelerating trống beat; it stays linear so the beat speeds up evenly. */
function climaxProgressAt(planT: number, duration: number): number {
  const climaxStart = duration * CLIMAX_FRACTION;
  if (duration <= climaxStart) return 0;
  return clamp((planT - climaxStart) / (duration - climaxStart), 0, 1);
}

/** Indices of the two tallest sticks, for the leader glow. */
function topTwo(heights: number[]): number[] {
  let bestI = -1;
  let bestV = -Infinity;
  let secondI = -1;
  let secondV = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i];
    if (h > bestV) {
      secondI = bestI;
      secondV = bestV;
      bestI = i;
      bestV = h;
    } else if (h > secondV) {
      secondI = i;
      secondV = h;
    }
  }
  return [bestI, secondI].filter((i) => i >= 0);
}

const reducedMotionQuery = (): boolean =>
  typeof window !== "undefined" &&
  !!window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Starts a race on `canvas` and returns a cancel function. Safe to call cancel at any time. */
export function runStickRace(opts: RunStickRaceOptions): () => void {
  const { canvas, names, duration, ending, onEvent, onDone, sfx } = opts;
  const ctx = canvas.getContext("2d");
  const count = names.length;
  if (count < 1) return () => {};

  const winner = pickIndex(count, secureRandom);
  const seed = Math.floor(secureRandom() * 2 ** 32);
  const plan = planStickRace({ count, winner, duration, ending, rng: seededRng(seed) });
  // Cosmetic only: how the sticks knock into each other. Its own rng stream, so it can never
  // change the plan (or the winner, which was drawn above).
  const physics = createStickPhysics(count, seededRng((seed ^ 0x5f3759df) >>> 0));

  const reducedMotion = reducedMotionQuery();
  const banner = document.getElementById("stickBanner");
  const ticker = document.getElementById("stickTicker");

  const setBanner = (text: string) => {
    if (!banner) return;
    banner.textContent = text;
    banner.hidden = !text;
  };
  const setTicker = (text: string) => {
    if (!ticker) return;
    ticker.textContent = text;
    ticker.hidden = !text;
  };

  let cancelled = false;
  let rafId = 0;
  let eventPtr = 0;
  let lastTickerAtMs = -Infinity;
  let tickerExpiresAtMs = 0;
  let popupStick = -1;
  let popupExpiresAtMs = 0;
  /** The finalists, once the showdown starts: they stay lit up until the finish. */
  let showdownSticks: number[] = [];
  let phase: "racing" | "finishing" = "racing";
  let finishStartMs = 0;
  const t0 = performance.now();
  let prevPlanT = 0;
  let prevFrameMs = t0;
  // Slow motion at the end, real time during a double-fall pause (see timing.ts).
  const clock = createRaceClock(duration, (t) => plan.pausedAt(t));

  // Stick positions for the physics, rebuilt only when the canvas size changes.
  let bodySize = "";
  let bodies: StickBodies | null = null;
  function bodiesFor(w: number, h: number, heights: number[]): StickBodies {
    const key = `${w}x${h}`;
    if (!bodies || key !== bodySize) {
      bodies = stickBodies(count, w, h);
      bodySize = key;
    }
    for (let i = 0; i < count; i++) bodies.reach[i] = Math.max(0, heights[i]) * bodies.cup.depth;
    return bodies;
  }

  /** Advances the stick physics and plays a knock for hard hits. Skipped under reduced motion. */
  function stepPhysics(dt: number, time: number, shake: number, w: number, h: number, heights: number[]) {
    if (reducedMotion) return;
    const hit = physics.step(dt, time, shake, bodiesFor(w, h, heights));
    if (hit > 0) sfx?.knock(hit);
  }

  sfx?.reset();

  function processEvents(planT: number, nowMs: number) {
    while (eventPtr < plan.events.length && plan.events[eventPtr].t <= planT) {
      const event = plan.events[eventPtr++];
      onEvent?.(event);
      if (event.type === "nearMiss" || event.type === "fakeOut") {
        popupStick = event.stick;
        popupExpiresAtMs = nowMs + POPUP_MS;
        setTicker("Suýt nữa! (So close!)");
        tickerExpiresAtMs = nowMs + POPUP_MS;
        sfx?.sting();
      } else if (event.type === "leadChange") {
        if (nowMs - lastTickerAtMs >= TICKER_MIN_GAP_MS) {
          const name = names[event.to] ?? "";
          setTicker(`${name} vượt lên! (${name} takes the lead!)`);
          tickerExpiresAtMs = nowMs + TICKER_MS;
          lastTickerAtMs = nowMs;
        }
      } else if (event.type === "showdown") {
        showdownSticks = event.sticks;
        const many = event.sticks.length >= 3;
        setTicker(many ? "Ba quẻ giằng co! (Three sticks neck and neck!)" : "Hai quẻ giằng co! (Neck and neck!)");
        tickerExpiresAtMs = nowMs + TICKER_MS;
        lastTickerAtMs = nowMs;
        sfx?.sting();
      } else if (event.type === "doubleFall") {
        sfx?.doubleFall();
      } else if (event.type === "finish") {
        sfx?.finish();
      }
    }
  }

  function renderRacing(planT: number, nowMs: number) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || !ctx) return;

    const heights = new Array<number>(count);
    for (let i = 0; i < count; i++) heights[i] = plan.heightAt(i, planT);

    const highlight = showdownSticks.length ? [...showdownSticks] : topTwo(heights);
    if (popupStick >= 0 && nowMs < popupExpiresAtMs && !highlight.includes(popupStick)) {
      highlight.push(popupStick);
    } else if (nowMs >= popupExpiresAtMs) {
      popupStick = -1;
    }
    if (nowMs >= tickerExpiresAtMs) setTicker("");

    setBanner(plan.pausedAt(planT) ? "Hai quẻ cùng rơi — xin lại! (Two sticks fell — shake again!)" : "");

    const shake = reducedMotion ? 0 : plan.shakeAt(planT);
    // While the cup is frozen for "shake again", the sticks freeze with it.
    stepPhysics(plan.pausedAt(planT) ? 0 : planT - prevPlanT, planT, shake, w, h, heights);
    prevPlanT = planT;

    const scene: StickScene = {
      names,
      heights,
      cupShake: shake,
      lean: reducedMotion ? undefined : physics.lean,
      slide: reducedMotion ? undefined : physics.slide,
      time: planT,
      highlight,
    };
    drawSticks(ctx, w, h, scene);
  }

  function renderFinishing(progress: number, lift: number, nowMs: number) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || !ctx) return;

    const heights = new Array<number>(count);
    for (let i = 0; i < count; i++) heights[i] = plan.heightAt(i, duration);
    if (nowMs >= tickerExpiresAtMs) setTicker("");
    setBanner("");

    // The cup has stopped; the sticks settle back on their own.
    stepPhysics((nowMs - prevFrameMs) / 1000, duration, 0, w, h, heights);

    const scene: StickScene = {
      names,
      heights,
      cupShake: 0,
      lean: reducedMotion ? undefined : physics.lean,
      slide: reducedMotion ? undefined : physics.slide,
      time: duration,
      highlight: [winner],
      fallen: [{ index: winner, progress, lift }],
    };
    drawSticks(ctx, w, h, scene);
  }

  function frame(now: number) {
    if (cancelled) return;

    if (phase === "racing") {
      const planT = clock.advance((now - prevFrameMs) / 1000);
      if (planT < duration) {
        processEvents(planT, now);
        sfx?.tick(plan.shakeAt(planT), climaxProgressAt(planT, duration));
        renderRacing(planT, now);
        prevFrameMs = now;
        rafId = requestAnimationFrame(frame);
        return;
      }
      phase = "finishing";
      finishStartMs = now;
      processEvents(duration, now);
    }

    const finishS = (now - finishStartMs) / 1000;
    const fallProgress = clamp(finishS / FINISH_FALL_S, 0, 1);
    const lift = clamp((finishS - FINISH_FALL_S - FINISH_REST_S) / FINISH_LIFT_S, 0, 1);
    renderFinishing(fallProgress, lift, now);
    prevFrameMs = now;
    if (lift < 1) {
      rafId = requestAnimationFrame(frame);
      return;
    }
    setBanner("");
    setTicker("");
    onDone(winner, plan.order);
  }

  rafId = requestAnimationFrame(frame);

  return () => {
    if (cancelled) return;
    cancelled = true;
    cancelAnimationFrame(rafId);
    setBanner("");
    setTicker("");
    sfx?.reset();
  };
}
