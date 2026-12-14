import { describe, expect, it } from "vitest";
import { defaultState, type WheelState } from "../src/state";
import { parseState, serializeState } from "../src/url";

/** Parse a full link the way the page does on load. */
const parse = (link: string) => {
  const u = new URL(link);
  return parseState(u.search, u.hash);
};
const BASE = "https://example.com/wheel/";
const state = (over: Partial<WheelState>): WheelState => ({
  ...defaultState(),
  ...over,
});

describe("parseState", () => {
  it("gives the default wheel for a bare link", () => {
    expect(parse(BASE)).toEqual(defaultState());
  });

  it("reads a typical shared link", () => {
    expect(
      parse(
        BASE +
          "#items=Alice,Bob,Charlie&title=Who%20presents%3F&music=arcade&spin=10&vol=80&bg=1&ending=dramatic",
      ),
    ).toEqual(
      state({
        items: ["Alice", "Bob", "Charlie"],
        title: "Who presents?",
        music: "arcade",
        spin: 10,
        vol: 80,
        bg: true,
        ending: "dramatic",
      }),
    );
  });

  it("reads entries with commas from repeated item= keys", () => {
    expect(parse(BASE + "#item=Smith%2C%20J&item=Doe%2C%20A").items).toEqual([
      "Smith, J",
      "Doe, A",
    ]);
  });

  it("combines items= and item= from the same source", () => {
    expect(parse(BASE + "#items=a,b&item=c").items).toEqual(["a", "b", "c"]);
  });

  it("trims entries and drops blank ones", () => {
    expect(parse(BASE + "#items=%20a%20,,b,%20").items).toEqual(["a", "b"]);
  });

  it("keeps unicode and emoji entries", () => {
    const s = state({ items: ["Phở", "Bánh mì", "🍕 Pizza"] });
    expect(parse(BASE + serializeState(s)).items).toEqual(s.items);
  });

  it("accepts the old query-string form", () => {
    expect(parse(BASE + "?items=x,y&title=Q&spin=4")).toMatchObject({
      items: ["x", "y"],
      title: "Q",
      spin: 4,
    });
  });

  it("prefers the hash over the query, key by key", () => {
    const s = parse(BASE + "?items=q1,q2&title=FromQuery&vol=10#title=FromHash");
    expect(s.title).toBe("FromHash");
    expect(s.items).toEqual(["q1", "q2"]); // hash has no items, so query items are used
    expect(s.vol).toBe(10);
  });

  it("takes entries only from the hash when the hash has any", () => {
    expect(parse(BASE + "?items=q1,q2#item=h1").items).toEqual(["h1"]);
  });

  it("allows an empty title", () => {
    expect(parse(BASE + "#title=").title).toBe("");
  });

  it("falls back to defaults for invalid values", () => {
    const s = parse(
      BASE + "#music=metal&spin=1&vol=101&ending=weird&yt=short&ytlist=abc&ytt=-5",
    );
    expect(s).toEqual(defaultState());
  });

  it("accepts boundary values", () => {
    expect(parse(BASE + "#spin=2&vol=0")).toMatchObject({ spin: 2, vol: 0 });
    expect(parse(BASE + "#spin=30&vol=100")).toMatchObject({ spin: 30, vol: 100 });
    expect(parse(BASE + "#spin=6.5").spin).toBe(6.5);
  });

  it("reads bg as 1/true, anything else as off", () => {
    expect(parse(BASE + "#bg=true").bg).toBe(true);
    expect(parse(BASE + "#bg=0").bg).toBe(false);
  });

  it("accepts the tet music preset", () => {
    expect(parse(BASE + "#music=tet").music).toBe("tet");
  });

  it("drops musicurl when a YouTube link is present", () => {
    expect(
      parse(BASE + "#musicurl=https%3A%2F%2Fx.com%2Fa.mp3&yt=dQw4w9WgXcQ&ytt=42"),
    ).toMatchObject({ musicurl: "", yt: "dQw4w9WgXcQ", ytt: 42 });
  });
});

describe("serializeState", () => {
  it("writes the default wheel", () => {
    expect(serializeState(defaultState())).toBe(
      "#items=Pizza,Sushi,Tacos,Ramen,Burgers,Salad&title=What%E2%80%99s%20for%20lunch%3F&music=upbeat&spin=6&vol=50",
    );
  });

  it("switches to item= when any entry has a comma", () => {
    expect(serializeState(state({ items: ["a,b", "c"], title: "" }))).toBe(
      "#item=a%2Cb&item=c&music=upbeat&spin=6&vol=50",
    );
  });

  it("writes YouTube fields and leaves out musicurl", () => {
    expect(
      serializeState(
        state({ yt: "dQw4w9WgXcQ", ytlist: "PLabcdefghij", ytt: 30, musicurl: "x" }),
      ),
    ).toContain("&yt=dQw4w9WgXcQ&ytlist=PLabcdefghij&ytt=30&spin=");
  });

  it("round-trips any valid state", () => {
    const samples: WheelState[] = [
      defaultState(),
      state({ items: ["One"], title: "Solo", music: "none", spin: 20, vol: 0 }),
      state({ items: ["a & b", "c=d", "e#f", "50%", "x,y"], bg: true }),
      state({ musicurl: "https://cdn.example.com/song.mp3?x=1&y=2", ending: "dramatic" }),
      state({ yt: "dQw4w9WgXcQ", ytt: 90, music: "chill" }),
      state({ ytlist: "PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG" }),
    ];
    for (const s of samples) expect(parse(BASE + serializeState(s))).toEqual(s);
  });

  // Known bug carried over from the original page: an empty title is left out
  // of the link, so it comes back as the default title. Remove `.fails` once fixed.
  it.fails("keeps an empty title", () => {
    const s = state({ title: "" });
    expect(parse(BASE + serializeState(s)).title).toBe("");
  });
});
