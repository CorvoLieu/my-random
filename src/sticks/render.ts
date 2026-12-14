/**
 * Draws the Xin xăm cup scene: a red lacquer cup with gold bands, bamboo sticks fanning out of
 * its mouth, leaders glowing gold, and fallen sticks resting on the floor. Pure drawing — no
 * timing loop and no randomness live here; the caller supplies `time` as a phase and `heights` /
 * `fallen` as already-decided state. A later ticket maps the race plan onto this scene.
 */
import { cupGeometry, layoutSticks, pokeLength, zoomToFit, type CupGeometry, type StickLayout } from "./layout";
import { cupPose, SWING_HZ } from "./shake";
import { ellipsize } from "./text";

export interface StickScene {
  names: string[];
  /** 0..1 inside the cup, >1 out of the cup. */
  heights: number[];
  /** 0..1, drives wobble/tilt. */
  cupShake: number;
  /** Seconds, phase for the wobble. */
  time: number;
  /** Sticks to glow (leaders). */
  highlight?: number[];
  /** Sticks tumbling out to the floor, progress 0..1. */
  fallen?: { index: number; progress: number }[];
  /** 1 = whole cup, >1 zooms toward the cup's mouth. */
  zoom?: number;
  /** Extra sideways lean of each stick inside the cup, radians (from the stick physics). */
  lean?: ArrayLike<number>;
  /** Sideways slide of each stick's mouth end across the cup, px (from the stick physics). */
  slide?: ArrayLike<number>;
}

const TAU = Math.PI * 2;

const CUP_RED = "#b3241b";
const CUP_RED_DARK = "#7c140f";
const CUP_RED_LIGHT = "#d8493a";
const GOLD = "#e8b84b";
const GOLD_DARK = "#a9791f";
const STICK_COLOR = "#d9c48a";
const STICK_SHADE = "#b89f66";
/** Red lacquer on the end of each stick, behind its name, like a real thẻ xăm. */
const LACQUER = "#c8231b";
const LACQUER_DARK = "#8e1510";
const LABEL_TEXT = "#fffaf0";

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Layout only changes with (count, width, height), so skip re-measuring every stick on every
 *  frame — a 40-60 name race redoes this math at 60fps otherwise. One-entry cache: a resize or
 *  entry-count change naturally invalidates it since the key changes. */
let layoutCache: { key: string; result: StickLayout[] } | null = null;
function cachedLayoutSticks(n: number, w: number, h: number): StickLayout[] {
  const key = `${n}:${w}:${h}`;
  if (layoutCache && layoutCache.key === key) return layoutCache.result;
  const result = layoutSticks(n, w, h);
  layoutCache = { key, result };
  return result;
}

/** Truncating with Intl.Segmenter + binary-search measureText is the expensive part of painting a
 *  label; cache the result per (name, font size, available-length bucket) so it's only paid once
 *  per distinct size a name is drawn at, not every frame. Bucketed to a few px so panning/jitter
 *  in the available length doesn't keep missing the cache. */
const ellipsizeCache = new Map<string, string>();
const ELLIPSIZE_CACHE_LIMIT = 1000;
function cachedEllipsize(
  ctx: CanvasRenderingContext2D,
  name: string,
  fontSize: number,
  maxLen: number,
): string {
  const bucket = Math.round(maxLen / 2) * 2;
  const key = `${fontSize}|${bucket}|${name}`;
  const hit = ellipsizeCache.get(key);
  if (hit !== undefined) return hit;
  const label = ellipsize(name, (candidate) => ctx.measureText(candidate).width <= bucket);
  if (ellipsizeCache.size >= ELLIPSIZE_CACHE_LIMIT) ellipsizeCache.clear();
  ellipsizeCache.set(key, label);
  return label;
}

export function drawSticks(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  scene: StickScene,
): void {
  const cv = ctx.canvas;
  const d = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
  const W = Math.round(cssW * d);
  const H = Math.round(cssH * d);
  if (!W || !H) return;
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.scale(d, d); // draw everything below in CSS-pixel units

  const geo = cupGeometry(cssW, cssH);
  const shake = clamp(scene.cupShake ?? 0, 0, 1);
  const zoom = fitZoom(cssW, cssH, scene, geo, shake);
  if (zoom > 1) {
    ctx.translate(geo.cx, geo.mouthY);
    ctx.scale(zoom, zoom);
    ctx.translate(-geo.cx, -geo.mouthY);
  }

  drawFloor(ctx, cssW, geo);
  drawFallenSticks(ctx, cssW, cssH, scene, geo);

  // The cup is shaken in one steady rhythm: left, right, left… (see shake.ts). The sticks are
  // drawn inside this transform, so they ride along with the cup.
  const { tilt, shiftX, lift } = cupPose(scene.time, shake, geo.mouthWidth);

  ctx.save();
  ctx.translate(geo.cx + shiftX, geo.cupBottomY - lift);
  ctx.rotate(tilt);
  ctx.translate(-geo.cx, -geo.cupBottomY);

  // Back to front: the cup, its dark opening and back rim, the sticks, then the cup's front
  // wall and front rim painted over the sticks, so they sit inside the cup rather than on it.
  drawCupBody(ctx, geo);
  drawCupOpening(ctx, geo);
  drawStandingSticks(ctx, cssW, cssH, scene, geo);
  drawCupFront(ctx, geo);

  ctx.restore();
  ctx.restore();
}

/** Room kept around the sticks' tips when zooming in, px: enough for the leader glow. */
const ZOOM_MARGIN = 18;

/**
 * The camera's zoom for this frame: what the scene asks for, pulled back just enough that no
 * standing stick's tip leaves the canvas. It checks the cup at both ends of its swing at the
 * current shake force (not this frame's pose), so the camera doesn't pump with every stroke,
 * and allows a little extra sideways for the sticks' own sliding and tilting.
 */
function fitZoom(w: number, h: number, scene: StickScene, geo: CupGeometry, shake: number): number {
  const wanted = clamp(scene.zoom ?? 1, 1, 4);
  if (wanted <= 1) return 1;
  const n = scene.names.length;
  const layout = cachedLayoutSticks(n, w, h);
  const fallen = new Set((scene.fallen ?? []).map((f) => f.index));
  const pokeLen = pokeLength(geo);
  const points: { x: number; y: number }[] = [];
  // The two extremes of the swing (swingAt = ±1) at the current force.
  const extremes = [cupPose(0.25 / SWING_HZ, shake, geo.mouthWidth), cupPose(0.75 / SWING_HZ, shake, geo.mouthWidth)];
  const wiggle = geo.mouthWidth * 0.12;
  for (let i = 0; i < n; i++) {
    if (fallen.has(i)) continue;
    const L = layout[i];
    const rise = Math.max(0, scene.heights[i] ?? 0) * pokeLen;
    const half = L.width / 2 + wiggle + rise * 0.12;
    const lx = L.x + Math.sin(L.angle) * rise;
    const ly = geo.mouthY - Math.cos(L.angle) * rise;
    for (const pose of extremes) {
      // The cup's transform (see drawSticks): rotate by tilt around its base, then shift and lift.
      const cos = Math.cos(pose.tilt);
      const sin = Math.sin(pose.tilt);
      for (const dx of [-half, half]) {
        const px = lx + dx - geo.cx;
        const py = ly - geo.cupBottomY;
        points.push({
          x: geo.cx + pose.shiftX + cos * px - sin * py,
          y: geo.cupBottomY - pose.lift + sin * px + cos * py,
        });
      }
    }
  }
  return zoomToFit(points, geo.cx, geo.mouthY, w, h, ZOOM_MARGIN, wanted);
}

function widthAt(geo: CupGeometry, y: number): number {
  const t = clamp((y - geo.cupTopY) / (geo.cupBottomY - geo.cupTopY), 0, 1);
  return geo.cupHalfWidthTop + (geo.cupHalfWidthBottom - geo.cupHalfWidthTop) * t;
}

function drawFloor(ctx: CanvasRenderingContext2D, w: number, geo: CupGeometry): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(geo.cx, geo.floorY, w * 0.5, Math.max(4, w * 0.015), 0, 0, TAU);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fill();
  ctx.restore();
}

function drawGoldBand(ctx: CanvasRenderingContext2D, geo: CupGeometry, yCenter: number, bandH: number): void {
  const halfW = widthAt(geo, yCenter);
  ctx.save();
  ctx.beginPath();
  ctx.rect(geo.cx - halfW, yCenter - bandH / 2, halfW * 2, bandH);
  const grad = ctx.createLinearGradient(geo.cx - halfW, 0, geo.cx + halfW, 0);
  grad.addColorStop(0, GOLD_DARK);
  grad.addColorStop(0.5, GOLD);
  grad.addColorStop(1, GOLD_DARK);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function drawCupBody(ctx: CanvasRenderingContext2D, geo: CupGeometry): void {
  const { cx, cupTopY, cupBottomY, cupHalfWidthTop, cupHalfWidthBottom } = geo;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - cupHalfWidthTop, cupTopY);
  ctx.lineTo(cx + cupHalfWidthTop, cupTopY);
  ctx.lineTo(cx + cupHalfWidthBottom, cupBottomY);
  ctx.quadraticCurveTo(cx, cupBottomY + 10, cx - cupHalfWidthBottom, cupBottomY);
  ctx.closePath();
  const grad = ctx.createLinearGradient(cx - cupHalfWidthTop, cupTopY, cx + cupHalfWidthTop, cupTopY);
  grad.addColorStop(0, CUP_RED_DARK);
  grad.addColorStop(0.5, CUP_RED_LIGHT);
  grad.addColorStop(1, CUP_RED);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = GOLD_DARK;
  ctx.stroke();
  ctx.restore();

  const bandH = Math.max(3, (cupBottomY - cupTopY) * 0.08);
  drawGoldBand(ctx, geo, cupTopY + (cupBottomY - cupTopY) * 0.3, bandH);
  drawGoldBand(ctx, geo, cupTopY + (cupBottomY - cupTopY) * 0.75, bandH);
}

/** Radii of the cup's opening, seen slightly from above. */
function mouthRadii(geo: CupGeometry): { rx: number; ry: number } {
  const rx = geo.cupHalfWidthTop;
  return { rx, ry: Math.max(5, rx * 0.22) };
}

/** The dark inside of the cup and the far half of its rim, behind the sticks. */
function drawCupOpening(ctx: CanvasRenderingContext2D, geo: CupGeometry): void {
  const { rx, ry } = mouthRadii(geo);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(geo.cx, geo.mouthY, rx, ry, 0, 0, TAU);
  ctx.fillStyle = "#3a0f0b";
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(geo.cx, geo.mouthY, rx, ry, 0, Math.PI, 0); // upper (far) half
  ctx.lineWidth = 4;
  ctx.strokeStyle = GOLD_DARK;
  ctx.stroke();
  ctx.restore();
}

/** The near wall of the cup (everything below the front edge of the rim) and the near half of
 *  the rim, painted over the sticks so their lower parts disappear into the cup. */
function drawCupFront(ctx: CanvasRenderingContext2D, geo: CupGeometry): void {
  const { rx, ry } = mouthRadii(geo);
  const { cx, mouthY, cupBottomY } = geo;
  const pad = 12; // covers the stroke and the cup's rounded base
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - rx - pad, mouthY);
  ctx.lineTo(cx - rx, mouthY);
  ctx.ellipse(cx, mouthY, rx, ry, 0, Math.PI, 0, true); // lower (near) half, left to right
  ctx.lineTo(cx + rx + pad, mouthY);
  ctx.lineTo(cx + rx + pad, cupBottomY + pad * 2);
  ctx.lineTo(cx - rx - pad, cupBottomY + pad * 2);
  ctx.closePath();
  ctx.clip();
  drawCupBody(ctx, geo);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, mouthY, rx, ry, 0, Math.PI, 0, true); // lower (near) half
  ctx.lineWidth = 4;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.restore();
}

/** Draws a bamboo stick shaft from `top` to `bottom` (y, centered on x=0) in the current transform. */
function drawStickShaft(ctx: CanvasRenderingContext2D, width: number, top: number, bottom: number): void {
  const w = width;
  ctx.beginPath();
  const withRoundRect = ctx as CanvasRenderingContext2D & {
    roundRect?: (x: number, y: number, w: number, h: number, r: number) => void;
  };
  if (withRoundRect.roundRect) withRoundRect.roundRect(-w / 2, top, w, bottom - top, w / 2.4);
  else ctx.rect(-w / 2, top, w, bottom - top);
  const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  grad.addColorStop(0, STICK_SHADE);
  grad.addColorStop(0.5, STICK_COLOR);
  grad.addColorStop(1, STICK_SHADE);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(60,40,20,0.5)";
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = "rgba(60,40,20,0.35)";
  ctx.lineWidth = 1;
  for (let y = top + 14; y < bottom; y += 16) {
    ctx.beginPath();
    ctx.moveTo(-w / 2, y);
    ctx.lineTo(w / 2, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Gap between a stick's tip and the start of its name. */
const LABEL_TIP_GAP = 6;

/**
 * Writes `name` on the stick itself: it starts just below the tip and reads downward, so it rises
 * and sinks with the stick, and whatever has sunk below the rim is hidden by the cup's front wall
 * like the rest of the stick. The space for it is fixed per stick (`labelLen`), so a name only gets
 * an ellipsis when it's longer than the stick's label area, never because the stick is low.
 */
function drawStickLabel(
  ctx: CanvasRenderingContext2D,
  name: string,
  tipRise: number,
  fontSize: number,
  labelLen: number,
  width: number,
): void {
  ctx.save();
  ctx.font = `600 ${fontSize}px Rubik, sans-serif`;
  const label = cachedEllipsize(ctx, name, fontSize, labelLen);
  const textLen = cachedTextWidth(ctx, label, fontSize);
  // The stick's end is lacquered red from the tip down past the name.
  const capLen = Math.max(width * 2.5, textLen + LABEL_TIP_GAP * 2);
  drawLacquerCap(ctx, width, -tipRise, capLen);

  ctx.translate(0, -tipRise + LABEL_TIP_GAP);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  drawLabelText(ctx, label, 0, 0, fontSize);
  ctx.restore();
}

/** The red lacquered end of a stick: `len` px down from `top`, with a thin gold edge so it stands
 *  out against the dark red background even on a very thin stick. */
function drawLacquerCap(ctx: CanvasRenderingContext2D, width: number, top: number, len: number): void {
  const w = width;
  ctx.save();
  ctx.beginPath();
  const withRoundRect = ctx as CanvasRenderingContext2D & {
    roundRect?: (x: number, y: number, w: number, h: number, r: number | number[]) => void;
  };
  if (withRoundRect.roundRect) withRoundRect.roundRect(-w / 2, top, w, len, [w / 2.4, w / 2.4, 0, 0]);
  else ctx.rect(-w / 2, top, w, len);
  const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  grad.addColorStop(0, LACQUER_DARK);
  grad.addColorStop(0.5, LACQUER);
  grad.addColorStop(1, LACQUER_DARK);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.min(1.5, Math.max(0.75, w * 0.12));
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.restore();
}

/** White text with a thin dark outline: readable on the red cap, and on the dark background when
 *  a long name spills past a thin stick. */
function drawLabelText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fontSize: number): void {
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.5, fontSize * 0.18);
  ctx.strokeStyle = "rgba(42,10,6,0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = LABEL_TEXT;
  ctx.fillText(text, x, y);
}

const textWidthCache = new Map<string, number>();
function cachedTextWidth(ctx: CanvasRenderingContext2D, text: string, fontSize: number): number {
  const key = `${fontSize}|${text}`;
  let width = textWidthCache.get(key);
  if (width === undefined) {
    width = ctx.measureText(text).width;
    if (textWidthCache.size >= ELLIPSIZE_CACHE_LIMIT) textWidthCache.clear();
    textWidthCache.set(key, width);
  }
  return width;
}

function drawStandingSticks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: StickScene,
  geo: CupGeometry,
): void {
  const n = scene.names.length;
  const layout = cachedLayoutSticks(n, w, h);
  const fallenSet = new Set((scene.fallen ?? []).map((f) => f.index));
  const highlightSet = new Set(scene.highlight ?? []);
  const pokeLen = pokeLength(geo);

  for (let i = 0; i < n; i++) {
    if (fallenSet.has(i)) continue;
    const L = layout[i];
    const height = scene.heights[i] ?? 0;
    const tipRise = Math.max(0, height) * pokeLen;
    // How far the stick leans inside the cup: the stick physics (collisions, inertia), if any.
    const sway = scene.lean?.[i] ?? 0;

    ctx.save();
    ctx.translate(L.x + (scene.slide?.[i] ?? 0), geo.mouthY);
    ctx.rotate(L.angle + sway);

    const isLeader = highlightSet.has(i);
    if (isLeader) {
      ctx.shadowColor = GOLD;
      ctx.shadowBlur = 16 + Math.sin(scene.time * 6) * 4;
    }
    // The shaft runs on down into the cup; the cup's front wall (drawn after) hides that part.
    drawStickShaft(ctx, L.width, -tipRise, pokeLen);
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";

    drawStickLabel(ctx, scene.names[i] ?? "", tipRise, L.fontSize, pokeLen * 0.85 - LABEL_TIP_GAP, L.width);
    ctx.restore();
  }
}

function drawFallenSticks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: StickScene,
  geo: CupGeometry,
): void {
  const list = scene.fallen ?? [];
  if (!list.length) return;
  const layout = cachedLayoutSticks(scene.names.length, w, h);
  const pokeLen = pokeLength(geo);

  list.forEach((f, order) => {
    const L = layout[f.index];
    if (!L) return;
    const p = clamp(f.progress, 0, 1);
    const ease = 1 - Math.pow(1 - p, 3);

    // It leaves the cup from wherever the physics last had it.
    const angle = L.angle + (scene.lean?.[f.index] ?? 0);
    const startX = L.x + (scene.slide?.[f.index] ?? 0) + Math.sin(angle) * pokeLen * 1.05;
    const startY = geo.mouthY - Math.cos(angle) * pokeLen * 1.05;
    const spread = (order - (list.length - 1) / 2) * (L.width + 6);
    const restX = geo.cx + spread;
    const restY = geo.floorY - L.width * 0.4;
    const arc = Math.sin(p * Math.PI) * pokeLen * 0.25;

    const x = startX + (restX - startX) * ease;
    const y = startY + (restY - startY) * ease - arc;
    // Falls flat away from center, tumbling on the way but settling exactly at restAngle by p=1.
    const restAngle = angle >= 0 ? Math.PI / 2 : -Math.PI / 2;
    const wobble = Math.sin(p * TAU * 2) * (1 - ease) * 0.6;
    const rot = angle + (restAngle - angle) * ease + wobble;

    const stickLen = Math.max(40, pokeLen * 0.55);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    drawStickShaft(ctx, L.width, -stickLen / 2, stickLen / 2);
    drawLacquerCap(ctx, L.width, -stickLen / 2, Math.max(L.width * 2.5, stickLen * 0.25));
    ctx.restore();

    if (p >= 0.98) {
      ctx.save();
      ctx.translate(x, y);
      ctx.font = `600 ${L.fontSize}px Rubik, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const maxLen = stickLen * 0.85;
      const label = cachedEllipsize(ctx, scene.names[f.index] ?? "", L.fontSize, maxLen);
      drawLabelText(ctx, label, 0, 0, L.fontSize);
      ctx.restore();
    }
  });
}
