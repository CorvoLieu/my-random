/**
 * Stick-race sound effects: a small synth in the house style of src/app.js's tone()/noise()/kick(),
 * driven by the race's choreography (src/sticks/plan.ts, src/sticks/run.ts) instead of wall-clock
 * timers. Every sound connects into the `dest` node the caller supplies, so it automatically
 * inherits S.vol and whatever the caller already does for mute/pause — this module never touches
 * volume itself. No sound plays until the caller calls one of these methods, so the browser's
 * autoplay gate (already handled by app.js's `ensureAC`) is respected for free.
 */

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Wooden clacks per second for a given shake density (plan.shakeAt's 0..1): sparse and loose at
 *  rest, rattling fast once the race is in full swing. */
export function clackRateHz(shake: number): number {
  return 1.5 + 11 * clamp(shake, 0, 1);
}

/** Trống beats per second inside the climax window (0 outside it, building to a fast roll by 1). */
export function climaxDrumRateHz(climax: number): number {
  return 2.5 + 7.5 * clamp(climax, 0, 1);
}

export interface StickSfx {
  /** Call every animation frame while the race is running (not during the finish fall, when the
   *  cup has already stopped). `shake` is plan.shakeAt(t); `climax` is 0 outside the climax window
   *  and ramps 0..1 inside it. */
  tick(shake: number, climax: number): void;
  /** A non-winner teases an exit: nearMiss or fakeOut, same short rising "ooh". */
  sting(): void;
  /** Two sticks pop up together; the cup freezes right after. */
  doubleFall(): void;
  /** Sticks knocked into each other (or the cup wall). `strength` is the physics hit strength;
   *  small hits are ignored and knocks are throttled so a busy bundle doesn't turn into noise. */
  knock(strength: number): void;
  /** The winning stick clears the cup. */
  finish(): void;
  /** Clears internal timers between races; call when a race starts and when it's cancelled. */
  reset(): void;
}

const MAX_DT = 0.1; // guards against a stale lastTick after an idle gap between races

/** Hit strength (rad/s, from the stick physics) below which a knock makes no sound. */
export const KNOCK_THRESHOLD = 0.6;
/** Hit strength at which a knock is at full volume. */
const KNOCK_FULL = 4;
/** Shortest gap between two knock sounds, seconds. */
const KNOCK_MIN_GAP = 0.045;

/** Volume 0..1 for a knock of this strength; 0 means stay silent. */
export function knockVolume(strength: number): number {
  if (!(strength >= KNOCK_THRESHOLD)) return 0;
  return clamp(0.25 + 0.75 * ((strength - KNOCK_THRESHOLD) / (KNOCK_FULL - KNOCK_THRESHOLD)), 0, 1);
}

/** Builds a stick-race sound effects engine. `ac` and `dest` are owned by the caller (app.js's
 *  existing AudioContext and master gain node); this module only ever adds nodes into `dest`. */
export function createStickSfx(ac: AudioContext, dest: AudioNode): StickSfx {
  let buf: AudioBuffer | null = null;
  function noiseBuffer(): AudioBuffer {
    if (!buf) {
      buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const c = buf.getChannelData(0);
      for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  function tone(freq0: number, freq1: number, t: number, d: number, type: OscillatorType, g: number): void {
    const o = ac.createOscillator();
    const e = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq0, t);
    if (freq1 !== freq0) o.frequency.exponentialRampToValueAtTime(freq1, t + d);
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(g, t + Math.min(0.015, d * 0.3));
    e.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(e);
    e.connect(dest);
    o.start(t);
    o.stop(t + d + 0.05);
  }

  function noiseHit(
    t: number,
    d: number,
    g: number,
    filterType: BiquadFilterType,
    freq: number,
    q?: number,
  ): void {
    const s = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const e = ac.createGain();
    s.buffer = noiseBuffer();
    f.type = filterType;
    f.frequency.value = freq;
    if (q !== undefined) f.Q.value = q;
    e.gain.setValueAtTime(g, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f);
    f.connect(e);
    e.connect(dest);
    s.start(t);
    s.stop(t + d + 0.02);
  }

  /** Wooden clack/rattle: a short bandpassed noise snap with a tiny pitched tap on top. */
  function clack(t: number): void {
    const hi = 1600 + Math.random() * 1400;
    noiseHit(t, 0.035 + Math.random() * 0.02, 0.22, "bandpass", hi, 4);
    tone(hi * 0.5, hi * 0.35, t, 0.02, "square", 0.05);
  }

  /** Trống beat: a low thump plus a bright snap, louder as the climax builds. */
  function drum(t: number, strength: number): void {
    const o = ac.createOscillator();
    const e = ac.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.14);
    e.gain.setValueAtTime(0.5 + 0.35 * strength, t);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(e);
    e.connect(dest);
    o.start(t);
    o.stop(t + 0.25);
    noiseHit(t, 0.04, 0.15 + 0.15 * strength, "highpass", 3000);
  }

  /** Rising "ooh": a sine climbing a fifth-ish with a quiet triangle doubling an octave up. */
  function sting(t: number): void {
    tone(380, 980, t, 0.42, "sine", 0.12);
    tone(570, 1470, t + 0.02, 0.38, "triangle", 0.06);
  }

  /** Cymbal crash: bright, long-decaying noise. */
  function crash(t: number): void {
    noiseHit(t, 0.9, 0.3, "highpass", 7000);
    noiseHit(t, 0.5, 0.18, "bandpass", 9000, 0.7);
  }

  /** Gong: a few slow, inharmonic low partials plus a metallic noise tap on the attack. */
  function gong(t: number): void {
    [55, 55 * 1.41, 55 * 2.37].forEach((f, i) =>
      tone(f, f * 0.97, t, 1.8 - i * 0.3, i === 0 ? "sine" : "triangle", 0.16 - i * 0.04),
    );
    noiseHit(t, 0.3, 0.1, "bandpass", 2500);
  }

  /** Stick-on-stick knock: a quieter, drier, higher clack scaled by how hard they hit. */
  function knockAt(t: number, volume: number): void {
    const hi = 2200 + Math.random() * 1600;
    noiseHit(t, 0.02 + Math.random() * 0.015, 0.14 * volume, "bandpass", hi, 6);
  }

  let lastKnock = -Infinity;
  let lastTick = -1;
  let clackPhase = 0;
  let drumPhase = 0;

  function tick(shake: number, climax: number): void {
    const now = ac.currentTime;
    const dt = lastTick < 0 ? 0 : clamp(now - lastTick, 0, MAX_DT);
    lastTick = now;

    const s = clamp(shake, 0, 1);
    if (s > 0) {
      clackPhase += dt * clackRateHz(s);
      while (clackPhase >= 1) {
        clackPhase -= 1;
        clack(now);
      }
    } else {
      clackPhase = 0;
    }

    const c = clamp(climax, 0, 1);
    if (c > 0) {
      drumPhase += dt * climaxDrumRateHz(c);
      while (drumPhase >= 1) {
        drumPhase -= 1;
        drum(now, c);
      }
    } else {
      drumPhase = 0;
    }
  }

  return {
    tick,
    sting: () => sting(ac.currentTime),
    doubleFall: () => crash(ac.currentTime),
    knock: (strength: number) => {
      const volume = knockVolume(strength);
      const now = ac.currentTime;
      if (volume <= 0 || now - lastKnock < KNOCK_MIN_GAP) return;
      lastKnock = now;
      knockAt(now, volume);
    },
    finish: () => gong(ac.currentTime),
    reset: () => {
      lastTick = -1;
      lastKnock = -Infinity;
      clackPhase = 0;
      drumPhase = 0;
    },
  };
}
