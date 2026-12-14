# CLAUDE.md

Link Wheel: a static random-picker wheel (Vite + TypeScript, no framework, no backend).
The whole wheel (entries, title, music, settings) is stored in the page URL. See README.md for the user-facing overview.

## Commands

```sh
npm run dev       # Vite dev server
npm test          # vitest run (tests/)
npm run build     # tsc --noEmit, then vite build -> dist/
npm run preview   # serve dist/
```

Run `npm test` and `npm run build` before calling a change done; CI runs both.

## Code map

- `index.html`: markup only.
- `src/main.ts`: entry. Imports the CSS in cascade order (order matters), then `app.js`.
- `src/state.ts`: `WheelState` type, `DEFAULTS`, `MUSIC_PRESETS`.
- `src/url.ts`: share-link codec (`parseState` / `serializeState`).
- `src/music-link.ts`: pasted YouTube / audio URL -> `yt`, `ytlist`, `ytt`, `musicurl`.
- `src/random.ts`: shared randomness — `secureRandom` (the fair winner draw), `pickIndex`, `shuffle`.
- `src/view.ts`: the wheel <-> Xin xăm sticks view switch. Holds `DEFAULT_VIEW`, a **temporary Tết flag** — set it back to `"wheel"` after Tết to restore the wheel-only page; nothing else needs to change. The view itself is in-memory only, never part of the share link.
- `src/view-ui.ts`: wires the view switch to the DOM ("Draw type" dropdown built from `VIEWS` in view.ts, show/hide stage elements, per-view copy like "Spin time" vs "Race time").
- `src/tet-decor.ts`: falling hoa mai petal decoration for the Xin xăm view; cosmetic only, respects `prefers-reduced-motion`.
- `src/sticks/`: the Xin xăm stick race — `layout.ts` (cup/stick geometry), `render.ts` (canvas drawing), `plan.ts` (pure choreography around a pre-decided winner), `run.ts` (the animation loop), `timing.ts` (race clock: end slow-motion, real-time double-fall pause), `physics.ts` (purely visual stick collisions), `shake.ts` (cup swing), `history.ts` (Results notes), `sfx.ts` (sound effects), `fortune.ts` (cosmetic fortune text), `text.ts` (grapheme-safe ellipsis for stick labels).
- `src/app.js`: legacy untyped code (canvas wheel, Web Audio synth, YouTube player, UI). It is being split into typed `.ts` modules one piece at a time; prefer moving logic out into a tested `.ts` module over growing this file.
- `src/styles/`: plain CSS, one file per area. `tet.css` is the Tết red-and-gold dressing, gated on `body.tet`.
- `tests/`: vitest, node environment (no DOM). Only pure modules are tested.

## Rules

- **Share links are the database.** Links already shared must keep parsing the same way. Don't change the meaning of existing URL keys; add new keys and keep reading old ones. `tests/url.test.ts` guards this, so keep it passing.
- A new `WheelState` field needs changes in `state.ts` (type + default), `url.ts` (parse with validation and fallback to default, serialize), and a test.
- Known bug, kept as an `it.fails` test in `tests/url.test.ts`: an empty title isn't serialized, so it comes back as the default. If you fix it, flip that test to `it`.
- `vite.config.ts` uses `base: "./"` so the build works from any sub-path. Keep it.
- TypeScript is strict; `allowJs` is on but `app.js` is not type-checked.

## Deploy

Pushing to `main` runs `.github/workflows/cicd.yaml`: test, build, then `wrangler pages deploy dist --project-name=random-wheel` to Cloudflare Pages.
The project name must match in both the workflow and `wrangler.jsonc`. Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
So a push to `main` is a production deploy.

## Task board (Cline Kanban)

Tasks for this repo are tracked with Cline's `kanban` CLI (installed globally, https://github.com/cline/kanban).
The web board runs at http://127.0.0.1:3484. The board is per workspace and defaults to the current directory, so run commands from the repo root (or pass `--project-path`).

```sh
kanban task list [--column backlog|in_progress|review|done]
kanban task create --title "..." --prompt "..."     # lands in backlog
kanban task update --task-id <id> [--title ...] [--prompt ...]
kanban task link --task-id <waits> --linked-task-id <prerequisite>
kanban task unlink ...
kanban task start --task-id <id>     # launches an agent session in a worktree
kanban task done --task-id <id>      # moves to done AND deletes the task's worktree
kanban task delete --task-id <id>    # permanent
```

- Output is JSON (`{ "ok": true, ... }`). A Node `DEP0205` deprecation warning on stderr is harmless.
- `list`, `create`, `update`, `link` are safe to run freely.
- Ask the user before `start` (spawns an agent), `done`/`trash` (removes worktrees), or `delete`, especially with `--column`, which acts on a whole column.
- Write task prompts so they stand alone: an agent picking one up won't have this conversation.
- `kanban mcp` is deprecated; use the CLI.
