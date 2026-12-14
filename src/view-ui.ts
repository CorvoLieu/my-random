/**
 * Glue between the view switch (wheel <-> sticks) and the DOM. Owns the
 * "Draw type" dropdown, shows/hides the wheel vs. sticks stage, and swaps the
 * wording that differs between views. The view itself lives only in memory
 * here (see src/view.ts) — it is never written to the URL or storage, and
 * switching it never touches location.hash.
 */
import { DEFAULT_VIEW, VIEWS, isView, type View } from "./view";
import { drawSticks } from "./sticks/render";

const $ = <T extends Element = HTMLElement>(sel: string): T =>
  document.querySelector(sel) as T;

export interface ViewUIHandlers {
  /**
   * Called when SHAKE / XIN XĂM is pressed (click or Space). The race runner
   * (a later ticket) is wired in here.
   */
  onShake: () => void;
  /** Current entries, drawn as resting sticks while no race is running. */
  getNames: () => string[];
  /** Called right before the view actually changes, so a running race can be cancelled cleanly. */
  onViewChange?: (view: View) => void;
  /** True while a race is painting its own frames; the resting cup must not be drawn over it. */
  isRacing?: () => boolean;
}

export interface ViewUI {
  getView: () => View;
  /** Redraw the resting cup, e.g. after the entries change. */
  redraw: () => void;
}

/** Resting heights for the idle cup: a fixed, gentle up-and-down pattern so names peek out. */
const restHeight = (i: number): number => 0.18 + 0.14 * (((i * 37) % 7) / 6);

const PANEL_HEADING: Record<View, string> = {
  wheel: "Set up the wheel",
  sticks: "Set up the draw",
};
const SPIN_LABEL: Record<View, string> = {
  wheel: "Spin time",
  sticks: "Race time",
};
const ENDING_LABEL: Record<View, string> = {
  wheel: "How the wheel stops",
  sticks: "How the race ends",
};
const ENDING_NATURAL: Record<View, string> = {
  wheel: "Natural: slows down smoothly, like a real wheel",
  sticks: "Natural: a calm build-up to the finish",
};
const ENDING_DRAMATIC: Record<View, string> = {
  wheel: "Dramatic: long slow crawl that ends near a line",
  sticks: "Dramatic: lead changes, near-misses and maybe a re-shake",
};
const COPY_NOTE =
  "Anyone who opens this link gets the same entries, title, music and settings — in either view.";
const HINT: Record<View, string> = {
  wheel: "Click SPIN or press Space. Press M to pause or play the music.",
  sticks:
    "Click XIN XĂM or press Space to shake the cup. Press M to pause or play the music.",
};

export function initViewUI(handlers: ViewUIHandlers): ViewUI {
  let view: View = DEFAULT_VIEW;

  const viewSelect = $<HTMLSelectElement>("#viewSelect");
  for (const { value, label, icon } of VIEWS) {
    const option = new Option("", value);
    const iconEl = document.createElement("span");
    iconEl.className = "viewIcon";
    iconEl.setAttribute("aria-hidden", "true");
    iconEl.textContent = icon;
    option.append(iconEl, document.createTextNode(label));
    viewSelect.add(option);
  }
  const wheelCanvas = $<HTMLCanvasElement>("#wheel");
  const sticksCanvas = $<HTMLCanvasElement>("#sticks");
  const pointer = $<HTMLElement>(".ptr");
  const spinBtn = $<HTMLButtonElement>("#spinBtn");
  const shakeBtn = $<HTMLButtonElement>("#shakeBtn");
  const panelHeading = $<HTMLElement>("#panelHeading");
  const spinLabel = $<HTMLElement>("#spinLabel");
  const endingLabel = $<HTMLElement>("#endingLabel");
  const endingNatural = $<HTMLElement>("#endingNatural");
  const endingDramatic = $<HTMLElement>("#endingDramatic");
  const copyMsg = $<HTMLElement>("#copyMsg");
  const hint = $<HTMLElement>("#hintTxt");

  /** Draws the cup at rest with the current names. drawSticks sizes the canvas for devicePixelRatio. */
  function drawResting() {
    if (view !== "sticks") return;
    const w = sticksCanvas.clientWidth;
    const h = sticksCanvas.clientHeight;
    const ctx = sticksCanvas.getContext("2d");
    if (!w || !h || !ctx) return;
    const names = handlers.getNames();
    drawSticks(ctx, w, h, {
      names,
      heights: names.map((_, i) => restHeight(i)),
      cupShake: 0,
      time: 0,
    });
  }

  function applyView() {
    const sticks = view === "sticks";
    document.body.classList.toggle("tet", sticks);
    wheelCanvas.hidden = sticks;
    pointer.hidden = sticks;
    spinBtn.hidden = sticks;
    sticksCanvas.hidden = !sticks;
    shakeBtn.hidden = !sticks;
    viewSelect.value = view;
    panelHeading.textContent = PANEL_HEADING[view];
    spinLabel.textContent = SPIN_LABEL[view];
    endingLabel.textContent = ENDING_LABEL[view];
    endingNatural.textContent = ENDING_NATURAL[view];
    endingDramatic.textContent = ENDING_DRAMATIC[view];
    hint.textContent = HINT[view];
    drawResting();
  }

  function setView(v: View) {
    if (v === view) return;
    handlers.onViewChange?.(v);
    view = v;
    applyView();
  }

  viewSelect.addEventListener("change", () => {
    if (isView(viewSelect.value)) setView(viewSelect.value);
  });
  shakeBtn.addEventListener("click", handlers.onShake);

  // Resizes and late font loads redraw the resting cup, but never over a running race.
  const redrawIfIdle = () => {
    if (!handlers.isRacing?.()) drawResting();
  };
  new ResizeObserver(redrawIfIdle).observe(sticksCanvas);
  if (document.fonts) document.fonts.ready.then(redrawIfIdle);

  // Set once: the Copy button reuses this line for its "Copied…" feedback, so a view switch
  // must not overwrite it.
  copyMsg.textContent = COPY_NOTE;
  applyView();

  return { getView: () => view, redraw: drawResting };
}
