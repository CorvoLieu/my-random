/**
 * How the cup is shaken: one steady left-right-left rhythm whose size scales with the shake force
 * (plan.shakeAt). Shared by the renderer, which draws the cup in this pose, and the stick physics,
 * which feels the same swing (see physics.ts) and throws the sticks around with it.
 */

/** Full left-right-left shake strokes per second. */
export const SWING_HZ = 2.4;
/** Cup tilt at full force, in radians (about 10°). */
export const SWING_TILT = 0.17;
/** Sideways travel at full force, as a share of the cup's mouth width. */
export const SWING_SHIFT = 0.12;
/** How far the cup lifts at the end of each stroke at full force, as a share of the mouth width. */
export const SWING_LIFT = 0.025;

const OMEGA = 2 * Math.PI * SWING_HZ;

/** Where the cup is in its swing: -1 (far left) .. 1 (far right), one smooth continuous rhythm. */
export function swingAt(time: number): number {
  return Math.sin(time * OMEGA);
}

export interface CupPose {
  /** Tilt around the cup's base, radians; positive leans right. */
  tilt: number;
  /** Sideways offset, px. */
  shiftX: number;
  /** Upward offset, px. */
  lift: number;
}

/** The cup's pose at `time` for a shake force of 0..1. */
export function cupPose(time: number, shake: number, mouthWidth: number): CupPose {
  const s = swingAt(time);
  return {
    tilt: SWING_TILT * shake * s,
    shiftX: mouthWidth * SWING_SHIFT * shake * s,
    lift: mouthWidth * SWING_LIFT * shake * s * s,
  };
}
