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

export const otherView = (v: View): View => (v === "wheel" ? "sticks" : "wheel");
