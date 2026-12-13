// Dev-only visual check for src/sticks/render.ts. Not part of the production build
// (vite build only processes index.html). Serve with `npm run dev` -> /dev/sticks.html.
import { drawSticks, type StickScene } from "../src/sticks/render";

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;

const cv = $<HTMLCanvasElement>("#stage");
const ctx = cv.getContext("2d")!;
const countEl = $<HTMLInputElement>("#count");
const shakeEl = $<HTMLInputElement>("#shake");
const zoomEl = $<HTMLInputElement>("#zoom");
const countOut = $<HTMLSpanElement>("#countOut");
const shakeOut = $<HTMLSpanElement>("#shakeOut");
const zoomOut = $<HTMLSpanElement>("#zoomOut");

const NAME_POOL = [
  "Nguyễn Văn An",
  "Trần Thị Bình",
  "Lê Hoàng 🐉",
  "Phạm Minh Châu",
  "Đặng Gia Hân",
  "Hồ Ngọc Diệp",
  "Vũ Quang Huy",
  "Bùi Thanh Tâm",
  "Đỗ Khánh Vy 🧧",
  "Ngô Bảo Trâm",
  "Dương Anh Tuấn",
  "Lý Thu Hà",
];

function namesFor(n: number): string[] {
  return Array.from({ length: n }, (_, i) =>
    i < NAME_POOL.length ? NAME_POOL[i] : `${NAME_POOL[i % NAME_POOL.length]} ${i + 1}`,
  );
}

let heights: number[] = [];
let fallen: { index: number; progress: number }[] = [];

function randomizeHeights(): void {
  const n = +countEl.value;
  heights = Array.from({ length: n }, () => Math.random() * 1.15);
  fallen = [];
}

function dropOne(): void {
  const n = +countEl.value;
  if (!n) return;
  const index = Math.floor(Math.random() * n);
  fallen = [{ index, progress: 0 }];
}

countEl.addEventListener("input", () => {
  countOut.textContent = countEl.value;
  randomizeHeights();
});
shakeEl.addEventListener("input", () => {
  shakeOut.textContent = (+shakeEl.value).toFixed(2);
});
zoomEl.addEventListener("input", () => {
  zoomOut.textContent = (+zoomEl.value).toFixed(1);
});
$("#randomize").addEventListener("click", randomizeHeights);
$("#dropOne").addEventListener("click", dropOne);

randomizeHeights();

let last = performance.now();
function frame(now: number): void {
  const dt = (now - last) / 1000;
  last = now;

  fallen = fallen.map((f) => ({ ...f, progress: Math.min(1, f.progress + dt * 0.6) }));

  const n = +countEl.value;
  if (heights.length !== n) {
    const next = heights.slice(0, n);
    while (next.length < n) next.push(0);
    heights = next;
  }

  const leader = heights.reduce(
    (best, h, i) => (h > best.h ? { h, i } : best),
    { h: -1, i: -1 },
  ).i;

  const scene: StickScene = {
    names: namesFor(n),
    heights,
    cupShake: +shakeEl.value,
    time: now / 1000,
    highlight: leader >= 0 ? [leader] : [],
    fallen,
    zoom: +zoomEl.value,
  };

  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (w && h) drawSticks(ctx, w, h, scene);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
