import { describe, expect, it } from "vitest";
import { defaultState } from "../src/state";
import { parseState, serializeState } from "../src/url";
import { DEFAULT_VIEW, otherView, type View } from "../src/view";

describe("otherView", () => {
  it("flips wheel to sticks", () => {
    expect(otherView("wheel")).toBe("sticks");
  });

  it("flips sticks to wheel", () => {
    expect(otherView("sticks")).toBe("wheel");
  });
});

describe("DEFAULT_VIEW", () => {
  it("is a valid View", () => {
    const valid: View[] = ["wheel", "sticks"];
    expect(valid).toContain(DEFAULT_VIEW);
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
