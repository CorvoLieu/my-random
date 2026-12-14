import { describe, expect, it } from "vitest";
import { ellipsize, graphemes } from "../src/sticks/text";

describe("graphemes", () => {
  it("keeps precomposed Vietnamese diacritics as single units", () => {
    expect(graphemes("Nguyễn Văn Anh")).toEqual([
      "N", "g", "u", "y", "ễ", "n", " ", "V", "ă", "n", " ", "A", "n", "h",
    ]);
  });

  it("keeps multi-codepoint emoji intact", () => {
    // 🧧 (red envelope) is a single code point; 👨‍👩‍👧 is a ZWJ family sequence.
    expect(graphemes("🧧Tết")).toEqual(["🧧", "T", "ế", "t"]);
    expect(graphemes("👨‍👩‍👧 fam")).toEqual(["👨‍👩‍👧", " ", "f", "a", "m"]);
  });
});

describe("ellipsize", () => {
  const fitsLength = (max: number) => (candidate: string) => graphemes(candidate).length <= max;

  it("returns the text unchanged when it already fits", () => {
    expect(ellipsize("Bình", fitsLength(10))).toBe("Bình");
  });

  it("truncates to a grapheme-safe prefix plus an ellipsis", () => {
    expect(ellipsize("Nguyễn Văn Anh", fitsLength(5))).toBe("Nguy…");
  });

  it("never splits a diacritic or emoji mid-character while truncating", () => {
    const truncated = ellipsize("Tết 🧧 Nguyên Đán", fitsLength(4));
    for (const g of graphemes(truncated)) {
      expect(g.length).toBeGreaterThan(0);
    }
    expect(truncated.endsWith("…")).toBe(true);
    expect(graphemes(truncated).slice(0, -1).join("")).toBe(
      graphemes("Tết 🧧 Nguyên Đán").slice(0, 3).join(""),
    );
  });

  it("falls back to a bare ellipsis when only the ellipsis itself fits", () => {
    expect(ellipsize("Nguyễn Văn Anh", fitsLength(1))).toBe("…");
  });

  it("returns empty when even the ellipsis doesn't fit", () => {
    expect(ellipsize("Nguyễn Văn Anh", fitsLength(0))).toBe("");
  });

  it("is deterministic", () => {
    expect(ellipsize("Nguyễn Văn Anh", fitsLength(6))).toBe(
      ellipsize("Nguyễn Văn Anh", fitsLength(6)),
    );
  });
});
