/**
 * Stick physics for the Xin xăm cup. Purely visual: it only decides where each stick sits sideways
 * inside the cup and how it tilts. How high each stick rides (and so who wins) still comes from the
 * race plan, which this never reads or changes.
 *
 * A stick is two points that move on their own: its top end where it crosses the cup mouth, and
 * its bottom end resting on the cup floor. The stick is the line through them, so it can both slide
 * across the cup and tilt. The cup's swing throws both ends sideways (the mouth end more, since it
 * is further from the cup's base, which the cup pivots on), gravity pulls them toward whichever
 * side the cup is tipped to, and the floor gives them small random kicks. They can't pass through
 * each other or the cup wall: they bounce off, and the knock is reported for the sound.
 *
 * All x positions are px relative to the cup's centre line, in the cup's own (swinging) frame,
 * which is the frame the renderer draws the sticks in.
 */
import type { Rng } from "../random";
import { cupGeometry, layoutSticks, pokeLength } from "./layout";
import { SWING_HZ, SWING_SHIFT, SWING_TILT } from "./shake";

/** The inside of the cup, as the sticks feel it. */
export interface CupInterior {
  /** How far either side of centre a stick's mouth end can go before it touches the rim, px. */
  mouthHalf: number;
  /** Same, for the bottom end on the cup floor (the cup narrows toward the bottom), px. */
  floorHalf: number;
  /** From the mouth down to where the sticks' bottom ends rest, px. */
  depth: number;
  /** Cup height, px: the mouth is this far above the base the cup tilts around. */
  height: number;
  /** Mouth width, px; the cup's sideways travel scales with it. */
  mouthWidth: number;
}

/** The sticks in the cup, at rest, plus how far each one is poking out right now. */
export interface StickBodies {
  cup: CupInterior;
  /** Resting x of each stick's mouth end, left to right. */
  restX: ArrayLike<number>;
  /** Resting x of each stick's bottom end. */
  restFloorX: ArrayLike<number>;
  /** Each stick's width. */
  width: ArrayLike<number>;
  /** How far each stick's tip is above the mouth right now, px. Callers update this every frame. */
  reach: number[];
}

/** Gap kept from the rim's inner edge, px. */
const RIM = 3;

/** The sticks laid out in a `w` × `h` scene, ready for the physics. `reach` starts at 0. */
export function stickBodies(count: number, w: number, h: number): StickBodies {
  const geo = cupGeometry(w, h);
  const layout = layoutSticks(count, w, h);
  const height = geo.cupBottomY - geo.cupTopY;
  const depth = pokeLength(geo);
  const halfAtDepth =
    geo.cupHalfWidthTop + (geo.cupHalfWidthBottom - geo.cupHalfWidthTop) * Math.min(1, depth / height);
  return {
    cup: {
      mouthHalf: Math.max(1, geo.cupHalfWidthTop - RIM),
      floorHalf: Math.max(1, halfAtDepth - RIM),
      depth,
      height,
      mouthWidth: geo.mouthWidth,
    },
    restX: layout.map((l) => l.x - geo.cx),
    restFloorX: layout.map((l) => l.x - geo.cx - depth * Math.tan(l.angle)),
    width: layout.map((l) => l.width),
    reach: layout.map(() => 0),
  };
}

export interface StickPhysics {
  /** Sideways slide of each stick's mouth end from its resting place, px. */
  readonly slide: Float64Array;
  /** Extra tilt of each stick relative to its resting angle, radians. */
  readonly lean: Float64Array;
  /**
   * Advances the sticks by `dt` seconds, ending at `time` (race time, which drives the cup's swing),
   * under a shake force of 0..1. Returns how hard things hit during the step: the summed closing
   * speeds, in mouth-half-widths per second, for the knock sound.
   */
  step(dt: number, time: number, shake: number, bodies: StickBodies): number;
  /** Puts every stick back at rest. */
  reset(): void;
}

/** How strongly the cup's swing throws the sticks (share of the cup's own acceleration). */
const INERTIA = 0.55;
/** Gravity along the cup's floor when it tips, in cup heights per s². */
const GRAVITY = 9;
/** The bottom ends grip the floor: they feel this share of the push the mouth ends feel. */
const FLOOR_GRIP = 0.45;
/** Pull back toward the resting spread (1/s²): sticks in a cup fan back out when left alone. */
const STIFFNESS = 30;
/** Damping (1/s). */
const DAMPING = 4;
/** Per-stick looseness: each feels the push times a gain in [1 - spread, 1 + spread]. */
const GAIN_SPREAD = 0.35;
/** Random kicks from the cup floor at full shake, in mouth-half-widths per √s. */
const RATTLE = 0.9;
/** How much of its speed a stick keeps, bouncing off the cup wall. */
const WALL_BOUNCE = 0.45;
/** How much of their closing speed two sticks keep, bouncing apart. */
const STICK_BOUNCE = 0.3;
/** Physics step, seconds. Frames are split into steps this small so fast swings stay stable. */
const SUBSTEP = 1 / 240;
/** Longest frame we simulate; a longer gap (tab in the background) just jumps. */
const MAX_DT = 0.1;
/** Contact-resolution passes per step; a few let a knock travel along the bundle. */
const CONTACT_PASSES = 4;
/** On the floor the sticks bunch closer than their width (they sit side by side in depth too),
 *  but never closer than this share of their resting spacing, so they stay in order. */
const FLOOR_SPACING = 0.8;

const OMEGA = 2 * Math.PI * SWING_HZ;

export function createStickPhysics(count: number, rng: Rng): StickPhysics {
  const n = Math.max(0, Math.floor(count));
  const m = new Float64Array(n); // mouth end x
  const f = new Float64Array(n); // bottom end x
  const vm = new Float64Array(n);
  const vf = new Float64Array(n);
  const slide = new Float64Array(n);
  const lean = new Float64Array(n);
  const gain = new Float64Array(n);
  for (let i = 0; i < n; i++) gain[i] = 1 - GAIN_SPREAD + 2 * GAIN_SPREAD * rng();
  let placedFor: StickBodies | null = null;

  function place(b: StickBodies): void {
    for (let i = 0; i < n; i++) {
      m[i] = b.restX[i];
      f[i] = b.restFloorX[i];
    }
    vm.fill(0);
    vf.fill(0);
    placedFor = b;
  }

  /** Keeps one end inside the wall at ±limit; returns the impact speed (0 if none). */
  function wall(x: Float64Array, v: Float64Array, i: number, limit: number): number {
    if (x[i] > limit) {
      x[i] = limit;
      if (v[i] > 0) {
        const hit = v[i];
        v[i] = -v[i] * WALL_BOUNCE;
        return hit;
      }
    } else if (x[i] < -limit) {
      x[i] = -limit;
      if (v[i] < 0) {
        const hit = -v[i];
        v[i] = -v[i] * WALL_BOUNCE;
        return hit;
      }
    }
    return 0;
  }

  /**
   * Keeps sticks i and i+1 at least `sep` apart, measured at a point that moves `k` px for every
   * px the mouth end moves (k = 1 at the mouth, more further up the stick). Moves the mouth ends
   * (or the bottom ends, if `x` is the floor array). Returns the closing speed (0 if no hit).
   */
  function pair(x: Float64Array, v: Float64Array, i: number, apart: number, sep: number, k: number, vRel: number): number {
    if (apart >= sep) return 0;
    const push = (sep - apart) / (2 * k);
    x[i] -= push;
    x[i + 1] += push;
    if (vRel >= 0) return 0;
    const dv = ((1 + STICK_BOUNCE) * -vRel) / (2 * k);
    v[i] -= dv;
    v[i + 1] += dv;
    return -vRel;
  }

  function step(dt: number, time: number, shake: number, b: StickBodies): number {
    if (n === 0) return 0;
    if (placedFor !== b) place(b);
    const span = Math.min(Math.max(dt, 0), MAX_DT);
    if (span === 0) return 0;

    const { cup } = b;
    const scale = cup.mouthHalf;
    const steps = Math.ceil(span / SUBSTEP);
    const h = span / steps;
    const s = Math.max(0, shake);
    const kick = RATTLE * scale * s * Math.sqrt(h) * 2;
    const mouthCapSep = Math.min(1, (2 * cup.mouthHalf) / sum(b.width));
    let hits = 0;
    let t = time - span;

    for (let st = 0; st < steps; st++) {
      t += h;
      const sw = Math.sin(t * OMEGA);
      // The cup's sideways acceleration at a point `y` px above its base: its slide plus its tilt.
      const aShift = -cup.mouthWidth * SWING_SHIFT * s * OMEGA * OMEGA * sw;
      const aTilt = -SWING_TILT * s * OMEGA * OMEGA * sw;
      const gravity = GRAVITY * cup.height * Math.sin(SWING_TILT * s * sw);
      // In the cup's frame the sticks feel the opposite of the cup's acceleration.
      const pushMouth = gravity - INERTIA * (aShift + aTilt * cup.height);
      const pushFloor = FLOOR_GRIP * (gravity - INERTIA * (aShift + aTilt * (cup.height - cup.depth)));

      for (let i = 0; i < n; i++) {
        vm[i] += (gain[i] * pushMouth - STIFFNESS * (m[i] - b.restX[i]) - DAMPING * vm[i]) * h;
        vf[i] += (gain[i] * pushFloor - STIFFNESS * (f[i] - b.restFloorX[i]) - DAMPING * vf[i]) * h;
        if (kick > 0) {
          vm[i] += (rng() - 0.5) * kick;
          vf[i] += (rng() - 0.5) * kick * 0.5;
        }
        m[i] += vm[i] * h;
        f[i] += vf[i] * h;
      }

      for (let pass = 0; pass < CONTACT_PASSES; pass++) {
        let passHits = 0;
        for (let i = 0; i < n - 1; i++) {
          const j = i + 1;
          const sep = ((b.width[i] + b.width[j]) / 2) * mouthCapSep;
          // At the mouth.
          passHits += pair(m, vm, i, m[j] - m[i], sep, 1, vm[j] - vm[i]);
          // On the floor.
          const floorSep = Math.min(sep, FLOOR_SPACING * (b.restFloorX[j] - b.restFloorX[i]));
          passHits += pair(f, vf, i, f[j] - f[i], floorSep, 1, vf[j] - vf[i]);
          // Up at the shorter tip: tilting sticks can't cross above the mouth either.
          const r = Math.min(b.reach[i], b.reach[j]);
          if (r > 0) {
            const k = 1 + r / cup.depth;
            const tipI = m[i] + (m[i] - f[i]) * (r / cup.depth);
            const tipJ = m[j] + (m[j] - f[j]) * (r / cup.depth);
            const vTipI = vm[i] + (vm[i] - vf[i]) * (r / cup.depth);
            const vTipJ = vm[j] + (vm[j] - vf[j]) * (r / cup.depth);
            passHits += pair(m, vm, i, tipJ - tipI, sep, k, vTipJ - vTipI);
          }
        }
        // The wall goes last, so nothing ends a step pushed through it.
        for (let i = 0; i < n; i++) {
          passHits += wall(m, vm, i, cup.mouthHalf - b.width[i] / 2);
          passHits += wall(f, vf, i, cup.floorHalf - b.width[i] / 2);
        }
        if (pass === 0) hits += passHits;
      }
      // A last sweep each way so a bundle packed against the wall never overlaps or swaps order.
      pack(m, b, cup.mouthHalf, (i) => ((b.width[i] + b.width[i + 1]) / 2) * mouthCapSep);
      pack(f, b, cup.floorHalf, (i) =>
        Math.min(((b.width[i] + b.width[i + 1]) / 2) * mouthCapSep, FLOOR_SPACING * (b.restFloorX[i + 1] - b.restFloorX[i])),
      );
    }

    for (let i = 0; i < n; i++) {
      slide[i] = m[i] - b.restX[i];
      lean[i] =
        Math.atan((m[i] - f[i]) / b.cup.depth) - Math.atan((b.restX[i] - b.restFloorX[i]) / b.cup.depth);
    }
    return hits / scale;
  }

  function reset(): void {
    placedFor = null;
    m.fill(0);
    f.fill(0);
    vm.fill(0);
    vf.fill(0);
    slide.fill(0);
    lean.fill(0);
  }

  return { slide, lean, step, reset };
}

/** Pushes ends apart left to right from the left wall, then right to left from the right wall, so
 *  neighbours are at least `sep(i)` apart and everything is inside ±half. Feasible because the
 *  separations are scaled to fit (mouthCapSep). */
function pack(x: Float64Array, b: StickBodies, half: number, sep: (i: number) => number): void {
  const n = x.length;
  if (n === 0) return;
  x[0] = Math.max(x[0], -(half - b.width[0] / 2));
  for (let i = 0; i < n - 1; i++) x[i + 1] = Math.max(x[i + 1], x[i] + sep(i));
  x[n - 1] = Math.min(x[n - 1], half - b.width[n - 1] / 2);
  for (let i = n - 2; i >= 0; i--) x[i] = Math.min(x[i], x[i + 1] - sep(i));
}

function sum(a: ArrayLike<number>): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i];
  return total || 1;
}
