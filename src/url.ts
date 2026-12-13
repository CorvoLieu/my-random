/**
 * Share-link codec. The link is the app's only storage, so links people have
 * already shared must keep parsing the same way. tests/url.test.ts guards that.
 *
 * Accepted input (hash wins over query string, key by key):
 *   #items=a,b,c            comma list
 *   #item=a&item=b          repeated key, used when an entry contains a comma
 *   title, music, musicurl, yt, ytlist, ytt, spin, vol, bg, ending
 * Invalid or out-of-range values fall back to the defaults.
 */
import {
  MUSIC_PRESETS,
  defaultState,
  type MusicPreset,
  type WheelState,
} from "./state";

export function parseState(search: string, hash: string): WheelState {
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  const get = (k: string) => (h.has(k) ? h.get(k) : q.get(k));
  const s = defaultState();

  // Entries come as a whole from either the hash or the query, never mixed.
  const iS = h.has("items") || h.has("item") ? h : q;
  const list = [...(iS.get("items") || "").split(","), ...iS.getAll("item")]
    .map((x) => x.trim())
    .filter(Boolean);
  if (list.length) s.items = list;

  const title = get("title");
  if (title !== null) s.title = title;

  const m = get("music");
  if (MUSIC_PRESETS.includes(m as MusicPreset)) s.music = m as MusicPreset;

  s.musicurl = (get("musicurl") || "").trim();
  const yt = get("yt") || "";
  if (/^[\w-]{11}$/.test(yt)) s.yt = yt;
  const ytlist = get("ytlist") || "";
  if (/^[\w-]{10,}$/.test(ytlist)) s.ytlist = ytlist;
  const ytt = parseInt(get("ytt") || "");
  if (ytt > 0) s.ytt = ytt;
  if (s.yt || s.ytlist) s.musicurl = "";

  const spin = parseFloat(get("spin") || "");
  if (spin >= 2 && spin <= 30) s.spin = spin;
  const vol = parseInt(get("vol") || "");
  if (vol >= 0 && vol <= 100) s.vol = vol;
  if (get("ending") === "dramatic") s.ending = "dramatic";
  const bg = get("bg");
  if (bg !== null) s.bg = bg === "1" || bg === "true";
  return s;
}

/** Builds the hash ("#…") for a state. */
export function serializeState(s: WheelState): string {
  const e = encodeURIComponent;
  const p: string[] = [];
  if (s.items.some((x) => x.includes(",")))
    s.items.forEach((x) => p.push("item=" + e(x)));
  else p.push("items=" + s.items.map(e).join(","));
  if (s.title) p.push("title=" + e(s.title));
  p.push("music=" + s.music);
  if (s.yt) p.push("yt=" + s.yt);
  if (s.ytlist) p.push("ytlist=" + s.ytlist);
  if ((s.yt || s.ytlist) && s.ytt) p.push("ytt=" + s.ytt);
  if (s.musicurl && !s.yt && !s.ytlist) p.push("musicurl=" + e(s.musicurl));
  p.push("spin=" + s.spin, "vol=" + s.vol);
  if (s.bg) p.push("bg=1");
  if (s.ending === "dramatic") p.push("ending=dramatic");
  return "#" + p.join("&");
}
