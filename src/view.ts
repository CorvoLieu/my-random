/**
 * Which view the page opens in: the wheel, or the Tết "xin xăm" stick race.
 * This is a page-visit-only preference, NOT part of the share link or any
 * persisted storage (no localStorage, no cookies) — every page load,
 * including a shared link, starts at DEFAULT_VIEW. The user can switch for
 * the rest of the visit, but that choice is gone on the next load.
 *
 * DEFAULT_VIEW is a temporary Tết default. After Tết, set it back to
 * "wheel" and push — nothing else needs to change.
 */

export type View = "wheel" | "sticks";

/** Temporary Tết default. After Tết, change this to "wheel" and push; nothing else needs to change. */
export const DEFAULT_VIEW: View = "sticks";

/**
 * Every view, in the order the "Draw type" dropdown lists them. Adding a new game means adding its
 * id to `View` and an entry here (plus wiring its stage in view-ui.ts).
 */
export const VIEWS: ReadonlyArray<{ value: View; label: string; icon: string }> = [
  { value: "sticks", label: "Xin xăm (fortune sticks)", icon: "🏮" },
  { value: "wheel", label: "Wheel", icon: "🎡" },
];

/** Narrows a string (e.g. a <select> value) to a View. */
export const isView = (v: string): v is View => VIEWS.some((o) => o.value === v);
