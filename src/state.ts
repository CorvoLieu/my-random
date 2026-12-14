/** Everything a wheel is made of. All of it lives in the share link; nothing is stored anywhere else. */

export const MUSIC_PRESETS = [
  "none",
  "upbeat",
  "suspense",
  "chill",
  "arcade",
  "drumroll",
  "tet",
] as const;
export type MusicPreset = (typeof MUSIC_PRESETS)[number];

export type Ending = "natural" | "dramatic";

export interface WheelState {
  items: string[];
  title: string;
  /** Built-in synth track. Ignored while a custom link (yt / ytlist / musicurl) is set. */
  music: MusicPreset;
  /** Direct audio file link (e.g. .mp3). Empty when a YouTube link is used. */
  musicurl: string;
  /** YouTube video id (11 chars). */
  yt: string;
  /** YouTube playlist id. */
  ytlist: string;
  /** YouTube start time in seconds. */
  ytt: number;
  /** Spin duration in seconds (2–30). */
  spin: number;
  /** Volume 0–100. */
  vol: number;
  /** Keep music playing between spins. */
  bg: boolean;
  ending: Ending;
}

export const DEFAULTS: Readonly<WheelState> = {
  items: ["Pizza", "Sushi", "Tacos", "Ramen", "Burgers", "Salad"],
  title: "What’s for lunch?",
  music: "upbeat",
  musicurl: "",
  yt: "",
  ytlist: "",
  ytt: 0,
  spin: 6,
  vol: 50,
  bg: false,
  ending: "natural",
};

export const defaultState = (): WheelState => ({
  ...DEFAULTS,
  items: [...DEFAULTS.items],
});
