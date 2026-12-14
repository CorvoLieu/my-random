/**
 * Race clock: how wall-clock seconds map onto plan time. The final SLOW_WINDOW_S of plan time
 * plays in slow motion, so everything before it runs a little faster than real time. Shared by
 * the runner (which walks the plan) and the planner (which needs fixed on-screen beat lengths).
 */
const SLOW_WINDOW_S = 1;
const SLOW_FACTOR = 0.35;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface Split {
  fastWall: number;
  fastPlan: number;
  slowWall: number;
  slowPlan: number;
}

function split(duration: number): Split | null {
  const slowPlan = Math.min(SLOW_WINDOW_S, duration * 0.4);
  const slowWall = slowPlan / SLOW_FACTOR;
  const fastWall = duration - slowWall;
  const fastPlan = duration - slowPlan;
  if (slowPlan <= 0 || fastWall <= 0) return null;
  return { fastWall, fastPlan, slowWall, slowPlan };
}

/**
 * Wall-clock elapsed seconds -> plan time, both spanning [0, duration]. Identity almost
 * everywhere, but the final SLOW_WINDOW_S of *plan* time is stretched to take longer in wall
 * time (slow motion for the climax), while the time before it is compressed just enough that the
 * whole mapping still spans exactly [0, duration] in both directions. Does not touch the plan
 * itself — only how fast the caller walks through it. Falls back to the identity when the race is
 * too short for the slow-mo window to fit.
 */
export function mapRaceTime(wallElapsed: number, duration: number): number {
  const t = clamp(wallElapsed, 0, duration);
  const s = split(duration);
  if (!s) return t;
  if (t <= s.fastWall) return (t / s.fastWall) * s.fastPlan;
  const u = (t - s.fastWall) / s.slowWall;
  return s.fastPlan + u * s.slowPlan;
}

/** Plan seconds per wall second before the slow-motion window (>= 1). Multiply a beat that
 *  should last N real seconds on screen by this to get its length in plan time. */
export function fastSpeed(duration: number): number {
  const s = split(duration);
  return s ? s.fastPlan / s.fastWall : 1;
}

export interface RaceClock {
  /** Advances by `wallDt` real seconds and returns the new plan time (capped at duration). */
  advance(wallDt: number): number;
  /** Current plan time. */
  readonly planT: number;
}

/**
 * The runner's clock: walks plan time with mapRaceTime, except while `pausedAt(planT)` is true
 * (the cup frozen for "two sticks fell, shake again"), when plan time advances at real speed so
 * the pause lasts as long on screen as the plan says. Those paused seconds add to the race's
 * wall-clock length instead of being squeezed.
 */
export function createRaceClock(duration: number, pausedAt: (planT: number) => boolean): RaceClock {
  const k = fastSpeed(duration);
  let mappedWall = 0; // wall seconds as mapRaceTime sees them (pauses slowed back to real time)
  let planT = 0;
  return {
    advance(wallDt: number): number {
      const dt = Math.max(0, wallDt);
      mappedWall += pausedAt(planT) ? dt / k : dt;
      planT = mapRaceTime(mappedWall, duration);
      return planT;
    },
    get planT() {
      return planT;
    },
  };
}
