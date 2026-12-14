/** Text helpers for painting names on sticks. Pure (no canvas), so they're unit-testable. */

interface GraphemeSegmenter {
  segment(input: string): Iterable<{ segment: string }>;
}
type SegmenterCtor = new (
  locale?: string,
  options?: { granularity: string },
) => GraphemeSegmenter;

/** Splits text into user-perceived characters, so a combining Vietnamese diacritic or a
 *  multi-codepoint emoji is never cut in the middle. Falls back to code-point splitting
 *  (still surrogate-pair safe) where Intl.Segmenter isn't available. */
export function graphemes(text: string): string[] {
  const Ctor = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  if (Ctor) {
    const seg = new Ctor(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

/**
 * Longest grapheme-safe prefix of `text` that satisfies `fits`, with an ellipsis appended
 * when truncated. `fits` is the caller's "is this candidate short enough" check (e.g. a
 * pixel-width measurement), kept external so this stays pure.
 */
export function ellipsize(text: string, fits: (candidate: string) => boolean): string {
  if (fits(text)) return text;
  if (!fits("…")) return "";
  const g = graphemes(text);
  let lo = 0;
  let hi = g.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const candidate = g.slice(0, mid).join("") + "…";
    if (fits(candidate)) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? "…" : g.slice(0, lo).join("") + "…";
}
