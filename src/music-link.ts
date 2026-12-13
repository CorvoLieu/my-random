/** Turns a pasted music link into the fields stored in the share link, and back. */
import type { WheelState } from "./state";

export interface MusicLink {
  musicurl: string;
  yt: string;
  ytlist: string;
  ytt: number;
  /** Set when a YouTube link has neither a video nor a playlist in it. */
  error?: true;
}

export function parseMusicLink(input: string): MusicLink {
  const r: MusicLink = { musicurl: "", yt: "", ytlist: "", ytt: 0 };
  const v = input.trim();
  if (!v) return r;
  let u: URL;
  try {
    u = new URL(v.includes("://") ? v : "https://" + v);
  } catch {
    r.musicurl = v;
    return r;
  }
  const h = u.hostname.replace(/^(www|m)\./, "");
  const isYouTube =
    h === "youtu.be" ||
    h === "youtube.com" ||
    h.endsWith(".youtube.com") ||
    h === "youtube-nocookie.com";
  if (!isYouTube) {
    r.musicurl = v;
    return r;
  }
  let id =
    h === "youtu.be"
      ? u.pathname.slice(1).split("/")[0]
      : u.searchParams.get("v") || "";
  const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);
  if (m) id = m[1];
  if (/^[\w-]{11}$/.test(id)) r.yt = id;
  // "RD…" lists are YouTube's auto-generated mixes; they can't be embedded alongside a video.
  const l = u.searchParams.get("list") || "";
  if (/^[\w-]{10,}$/.test(l) && !(r.yt && /^RD/.test(l))) r.ytlist = l;
  const t = u.searchParams.get("t") || u.searchParams.get("start") || "";
  const tm = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (t && tm)
    r.ytt = (+tm[1] || 0) * 3600 + (+tm[2] || 0) * 60 + (+tm[3] || 0);
  if (!r.yt && !r.ytlist) r.error = true;
  return r;
}

/** The YouTube link shown in the music field for a state, or "" if it has none. */
export function youtubeLink(s: Pick<WheelState, "yt" | "ytlist" | "ytt">): string {
  if (s.yt)
    return (
      "https://www.youtube.com/watch?v=" +
      s.yt +
      (s.ytlist ? "&list=" + s.ytlist : "") +
      (s.ytt ? "&t=" + s.ytt : "")
    );
  return s.ytlist ? "https://www.youtube.com/playlist?list=" + s.ytlist : "";
}
