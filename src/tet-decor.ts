/**
 * Falling hoa mai petal decoration for the Tết "xin xăm" view. Purely
 * cosmetic: a capped set of DOM nodes whose fall is animated by CSS (see
 * tet.css). This module only picks each petal's randomized parameters and
 * creates/pauses the nodes — it never reads or writes WheelState, the URL,
 * or anything that affects the draw.
 */
import type { Rng } from "./random";

const MAX_PETALS = 14;
const CONTAINER_ID = "tetPetals";

export interface PetalParams {
  /** Horizontal start position, as a CSS percentage (0-100). */
  xPct: number;
  /** One fall cycle, in seconds. */
  durationS: number;
  /** Negative animation-delay, in seconds, so petals start mid-fall and don't all appear at once. */
  delayS: number;
  /** Petal size, in pixels. */
  sizePx: number;
  /** Max sideways drift during the fall, in pixels. */
  driftPx: number;
}

/** One petal's randomized look. Cosmetic only; rng defaults to Math.random (not the fairness draw). */
export function petalParams(rng: Rng = Math.random): PetalParams {
  const durationS = 9 + rng() * 7;
  return {
    xPct: rng() * 100,
    durationS,
    delayS: -(rng() * durationS),
    sizePx: 6 + rng() * 7,
    driftPx: 20 + rng() * 60,
  };
}

const reducedMotion = (): boolean =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function spawnPetals(container: HTMLElement): void {
  container.replaceChildren();
  if (reducedMotion()) return;
  for (let i = 0; i < MAX_PETALS; i++) {
    const { xPct, durationS, delayS, sizePx, driftPx } = petalParams();
    const petal = document.createElement("span");
    petal.className = "tetPetal";
    petal.style.setProperty("--x", `${xPct}%`);
    petal.style.setProperty("--dur", `${durationS}s`);
    petal.style.setProperty("--delay", `${delayS}s`);
    petal.style.setProperty("--size", `${sizePx}px`);
    petal.style.setProperty("--drift", `${driftPx}px`);
    container.appendChild(petal);
  }
}

/** Wires up the petal layer: spawns the capped set of nodes, and pauses them while the tab is hidden. */
export function initTetDecor(): void {
  const container = document.getElementById(CONTAINER_ID);
  if (!container) return;

  spawnPetals(container);

  document.addEventListener("visibilitychange", () => {
    container.classList.toggle("tetPaused", document.hidden);
  });
}
