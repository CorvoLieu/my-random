import { describe, expect, it } from "vitest";
import { parseMusicLink, youtubeLink } from "../src/music-link";

const ID = "dQw4w9WgXcQ";

describe("parseMusicLink", () => {
  it("returns nothing for an empty field", () => {
    expect(parseMusicLink("  ")).toEqual({ musicurl: "", yt: "", ytlist: "", ytt: 0 });
  });

  it.each([
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}`],
    [`https://m.youtube.com/watch?v=${ID}`],
    [`https://music.youtube.com/watch?v=${ID}`],
    [`https://www.youtube.com/shorts/${ID}`],
    [`https://www.youtube.com/embed/${ID}`],
    [`https://www.youtube-nocookie.com/embed/${ID}`],
    [`youtube.com/watch?v=${ID}`],
  ])("finds the video id in %s", (link) => {
    expect(parseMusicLink(link).yt).toBe(ID);
  });

  it("reads start times in seconds and h/m/s form", () => {
    expect(parseMusicLink(`https://youtu.be/${ID}?t=90`).ytt).toBe(90);
    expect(parseMusicLink(`https://youtu.be/${ID}?t=1m30s`).ytt).toBe(90);
    expect(parseMusicLink(`https://youtu.be/${ID}?t=1h2m3s`).ytt).toBe(3723);
    expect(parseMusicLink(`https://www.youtube.com/embed/${ID}?start=15`).ytt).toBe(15);
  });

  it("keeps playlists but drops auto-generated mixes next to a video", () => {
    expect(
      parseMusicLink(`https://www.youtube.com/watch?v=${ID}&list=PLabcdefghij`).ytlist,
    ).toBe("PLabcdefghij");
    expect(
      parseMusicLink(`https://www.youtube.com/watch?v=${ID}&list=RDabcdefghij`).ytlist,
    ).toBe("");
    expect(
      parseMusicLink("https://music.youtube.com/playlist?list=OLAK5uy_abcdefg"),
    ).toMatchObject({ yt: "", ytlist: "OLAK5uy_abcdefg" });
  });

  it("flags a YouTube link with no video or playlist", () => {
    expect(parseMusicLink("https://www.youtube.com/").error).toBe(true);
  });

  it("treats other links as a direct audio file", () => {
    expect(parseMusicLink(" https://cdn.example.com/song.mp3 ")).toEqual({
      musicurl: "https://cdn.example.com/song.mp3",
      yt: "",
      ytlist: "",
      ytt: 0,
    });
  });
});

describe("youtubeLink", () => {
  it("builds the link shown in the music field", () => {
    expect(youtubeLink({ yt: ID, ytlist: "", ytt: 0 })).toBe(
      `https://www.youtube.com/watch?v=${ID}`,
    );
    expect(youtubeLink({ yt: ID, ytlist: "PLabcdefghij", ytt: 30 })).toBe(
      `https://www.youtube.com/watch?v=${ID}&list=PLabcdefghij&t=30`,
    );
    expect(youtubeLink({ yt: "", ytlist: "PLabcdefghij", ytt: 0 })).toBe(
      "https://www.youtube.com/playlist?list=PLabcdefghij",
    );
    expect(youtubeLink({ yt: "", ytlist: "", ytt: 0 })).toBe("");
  });

  it("round-trips through parseMusicLink", () => {
    const f = { yt: ID, ytlist: "PLabcdefghij", ytt: 45 };
    expect(parseMusicLink(youtubeLink(f))).toEqual({ ...f, musicurl: "" });
  });
});
