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

/** Layout for `n` sticks fanning out of a cup mouth inside a `w` x `h` scene. */
export function layoutSticks(n: number, w: number, h: number): StickLayout[] {
  const count = Math.max(0, Math.floor(n));
  if (count === 0) return [];

  const { cx, mouthWidth } = cupGeometry(w, h);
  const slot = mouthWidth / count;
  // Never exceed the slot, so neighboring sticks can't overlap.
  const width = Math.min(Math.max(slot * 0.72, 2), slot);
  const maxFan = clamp(0.2 + count * 0.009, 0.2, 0.62);
  const base = Math.min(w, h);
  const fontSize = clamp(base * 0.045 - count * 0.09, 7, 22);

  const left = cx - mouthWidth / 2;
  const out: StickLayout[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1); // 0..1 left to right
    const spread = t * 2 - 1; // -1..1
    const x = clamp(
      left + slot * (i + 0.5),
      left + width / 2,
      left + mouthWidth - width / 2,
    );
    out.push({ x, angle: spread * maxFan, width, fontSize });
  }
  return out;
}
