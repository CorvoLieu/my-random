/**
 * Pure geometry for the Xin xăm cup and its fortune sticks. No DOM, no randomness, no timing —
 * just (count, width, height) -> positions, so it's deterministic and unit-testable. The renderer
 * (`render.ts`) imports `cupGeometry` too, so the sticks it draws line up with the cup it draws.
 */

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export interface CupGeometry {
  cx: number;
  /** Y of the cup mouth: where sticks emerge and get hidden below. */
  mouthY: number;
  mouthWidth: number;
  cupTopY: number;
  cupBottomY: number;
  cupHalfWidthTop: number;
  cupHalfWidthBottom: number;
  /** Y of the ground in front of the cup, where fallen sticks come to rest. */
  floorY: number;
}

export function cupGeometry(w: number, h: number): CupGeometry {
  const cx = w / 2;
  const cupBottomY = h * 0.94;
  const cupHeight = h * 0.4;
  const cupTopY = cupBottomY - cupHeight;
  const mouthWidth = clamp(Math.min(w * 0.58, cupHeight * 1.15), 1, w * 0.92);
  return {
    cx,
    mouthY: cupTopY,
    mouthWidth,
    cupTopY,
    cupBottomY,
    cupHalfWidthTop: mouthWidth / 2,
    cupHalfWidthBottom: (mouthWidth * 0.76) / 2,
    floorY: h * 0.97,
  };
}

/** How far above the mouth a stick's tip is at height 1 (and how far its shaft runs into the cup). */
export function pokeLength(geo: CupGeometry): number {
  return (geo.cupBottomY - geo.cupTopY) * 0.95;
}

export interface StickLayout {
  /** Base x of the stick where it meets the cup mouth, in px from the scene's left edge. */
  x: number;
  /** Fan angle in radians from vertical; negative leans left, positive leans right. */
  angle: number;
  /** Stick width in px. */
  width: number;
  /** Font size in px for the name painted on the stick. */
  fontSize: number;
}

/** Share of the mouth the sticks occupy, so the outer ones still clear the rim. */
const MOUTH_FILL = 0.84;
/** How far below the mouth the sticks' lines converge, as a multiple of the cup's height.
 *  The sticks rest deep in the cup and lean outward from there, so the fan is gentle. */
const PIVOT_DEPTH = 1.6;

/** Layout for `n` sticks standing in the cup: their bases spread across the opening and each one
 *  leans along the line from a point deep below the cup, like real sticks resting in an ống xăm. */
export function layoutSticks(n: number, w: number, h: number): StickLayout[] {
  const count = Math.max(0, Math.floor(n));
  if (count === 0) return [];

  const { cx, mouthWidth, cupTopY, cupBottomY } = cupGeometry(w, h);
  const usable = mouthWidth * MOUTH_FILL;
  const slot = usable / count;
  const base = Math.min(w, h);
  const fontSize = clamp(base * 0.045 - count * 0.09, 7, 22);
  // Never exceed the slot, so neighboring sticks can't overlap; and never fatter than a
  // stick should look when there are only a few of them.
  const width = Math.min(Math.max(slot * 0.72, 2), slot, Math.max(6, fontSize * 1.6));
  const pivotDepth = (cupBottomY - cupTopY) * PIVOT_DEPTH;

  const left = cx - usable / 2;
  const out: StickLayout[] = [];
  for (let i = 0; i < count; i++) {
    const x = left + slot * (i + 0.5);
    out.push({ x, angle: Math.atan((x - cx) / pivotDepth), width, fontSize });
  }
  return out;
}

/**
 * The largest zoom, up to `wanted`, that keeps every point inside a `w` × `h` scene with `margin`
 * px to spare, when zooming by scaling around (`anchorX`, `anchorY`). Never below 1: at zoom 1 the
 * scene is drawn as laid out. The camera uses this so a tall stick's tip is never cut off.
 */
export function zoomToFit(
  points: ReadonlyArray<{ x: number; y: number }>,
  anchorX: number,
  anchorY: number,
  w: number,
  h: number,
  margin: number,
  wanted: number,
): number {
  let zoom = Math.max(1, wanted);
  // A point at distance d from the anchor lands at anchor + zoom·d, so it fits while zoom ≤ room / d.
  const limit = (room: number, d: number) => {
    if (d > 1e-9) zoom = Math.min(zoom, room / d);
  };
  for (const p of points) {
    limit(anchorY - margin, anchorY - p.y); // above the anchor
    limit(h - margin - anchorY, p.y - anchorY); // below
    limit(anchorX - margin, anchorX - p.x); // left
    limit(w - margin - anchorX, p.x - anchorX); // right
  }
  return Math.max(1, zoom);
}
