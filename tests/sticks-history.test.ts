import { describe, expect, it } from "vitest";
import { doubleFallNote } from "../src/sticks/history";

describe("doubleFallNote", () => {
  const names = ["Lan", "Minh", "Ngọc Anh"];

  it("names both sticks that fell, in the order given", () => {
    expect(doubleFallNote(names, [2, 0])).toBe(
      "2 quẻ cùng rơi (2 sticks fell together): Ngọc Anh & Lan — xin lại (shaken again)",
    );
  });

  it("lists three or more with commas", () => {
    expect(doubleFallNote(names, [0, 1, 2])).toContain(": Lan, Minh & Ngọc Anh —");
  });

  it("doesn't crash on an index with no name", () => {
    expect(doubleFallNote(names, [0, 7])).toContain("Lan & ?");
  });
});
