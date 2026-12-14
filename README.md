# Link Wheel

A random picker wheel. Everything about a wheel (entries, title, music, settings) lives in the page link, so there is no backend and nothing is stored. Sharing a wheel means sharing its link.

## Xin xăm (temporary Tết default)

For Tết, the page opens in **Xin xăm** — a fortune-stick race — instead of the wheel. Each entry is a bamboo stick in a cup; shaking it makes the sticks jostle upward until one falls out as the winner. The original wheel is one pick away in the "Draw type" dropdown above the stage.

Share links are unchanged and work in both views: the same link (entries, title, music, volume, race/spin time, background, ending) applies whichever view you're looking at, and switching views never touches the link. This is a page-visit preference only — it is not stored anywhere, so every page load (including a shared link) opens in Xin xăm again.

**To revert after Tết:** set `DEFAULT_VIEW = "wheel"` in `src/view.ts`. Nothing else needs to change.

## Commands

```sh
npm install
npm run dev       # local dev server with live reload
npm test          # unit tests (share-link format, music links)
npm run build     # type-check + static build into dist/
npm run preview   # serve dist/ locally
```

`dist/` is plain static files. Host it anywhere (GitHub Pages, Cloudflare Pages, …).
It must be served over http(s). Opening `dist/index.html` directly as a file won't run module scripts.

## Layout

```
index.html          markup only
src/
  main.ts           entry: loads styles, then the app
  state.ts          WheelState type and defaults
  url.ts            share link <-> state (parseState / serializeState)
  music-link.ts     pasted YouTube / audio link -> state fields
  random.ts         shared randomness: secureRandom (fair draw), pickIndex, shuffle
  view.ts           wheel <-> sticks view switch, DEFAULT_VIEW
  view-ui.ts        wires the view switch to the DOM (dropdown, per-view labels)
  tet-decor.ts      falling petal decoration for the Xin xăm view
  sticks/           Xin xăm stick race: layout, rendering, choreography, sound, fortunes
  app.js            the rest of the original app (wheel, audio, YouTube, UI), still to be split up
  styles/           CSS, imported in cascade order by main.ts
tests/
```

## Share links are the database

Links people already have must keep working. Any change to `src/url.ts` must keep
`tests/url.test.ts` passing. To change the format, add new keys and keep reading old ones.

Known issue: an empty title is not written to the link, so it comes back as the
default title (`it.fails` test in `tests/url.test.ts`).
