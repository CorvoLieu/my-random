import { describe, expect, it } from "vitest";
import { defaultState } from "../src/state";
import { parseState, serializeState } from "../src/url";
import { DEFAULT_VIEW, VIEWS, isView } from "../src/view";

describe("VIEWS", () => {
  it("lists every view once, each with a label", () => {
    const values = VIEWS.map((o) => o.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toEqual(expect.arrayContaining(["wheel", "sticks"]));
    for (const o of VIEWS) expect(o.label.trim()).not.toBe("");
  });
});

describe("isView", () => {
  it("accepts every listed view and nothing else", () => {
    for (const o of VIEWS) expect(isView(o.value)).toBe(true);
    for (const v of ["", "Wheel", "mode", "sticks ", "duck"]) expect(isView(v)).toBe(false);
  });
});

describe("DEFAULT_VIEW", () => {
  it("is one of the listed views", () => {
    expect(isView(DEFAULT_VIEW)).toBe(true);
  });
});

describe("view never leaks into links", () => {
  it("serializeState(parseState(...)) of a typical link contains no view/mode key", () => {
    const link =
      "#items=Alice,Bob,Charlie&title=Who%20presents%3F&music=arcade&spin=10&vol=80&bg=1&ending=dramatic";
    const u = new URL("https://example.com/wheel/" + link);
    const state = parseState(u.search, u.hash);
    const out = serializeState(state);
    expect(out).not.toMatch(/(^|[#&])(view|mode)=/);
  });

  it("holds for the default state too", () => {
    const out = serializeState(defaultState());
    expect(out).not.toMatch(/(^|[#&])(view|mode)=/);
  });
});
