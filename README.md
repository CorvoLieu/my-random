# Link Wheel

A random picker wheel. Everything about a wheel (entries, title, music, settings) lives in the page link, so there is no backend and nothing is stored. Sharing a wheel means sharing its link.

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
  app.js            the rest of the original app (wheel, audio, YouTube, UI), still to be split up
  styles/           CSS, imported in cascade order by main.ts
tests/
```

## Share links are the database

Links people already have must keep working. Any change to `src/url.ts` must keep
`tests/url.test.ts` passing. To change the format, add new keys and keep reading old ones.

Known issue: an empty title is not written to the link, so it comes back as the
default title (`it.fails` test in `tests/url.test.ts`).
