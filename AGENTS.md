# AGENTS.md

Stride: a personal, walking-only GPS tracker. React 19 + TypeScript + Vite PWA, wrapped by Capacitor 8 for Android/iOS. Local-first: all data lives in IndexedDB (Dexie). There is no backend, account or server. The repo is `n30-walks`; the product, app id (`com.n30.stride`), DB name and file formats are all "Stride".

## Commands

```bash
npm ci                                   # install (Node 22 in CI; README says 20+)
npm run lint                             # ESLint (flat config); CI gate
npm test                                 # all unit tests (vitest run); CI gate
npx vitest run src/lib/stats.test.ts     # one test file
npx vitest run -t "excursion"            # tests matching a name
npm run typecheck                        # tsc -b (no separate tsconfig for scripts/configs)
npm run build                            # tsc -b && vite build -> dist/
npm run dev                              # vite on :5173, bound to LAN
npm run build && npm run e2e             # Playwright smoke test against vite preview on :4319
node scripts/mobile.mjs android --no-open  # build + generate/patch android/ (what CI runs)
```

- `npm run e2e` includes a full MP4 export: with software WebGL in a sandbox it takes **~1 hour**, and map/terrain hosts are usually blocked. Don't run it routinely; for UI changes, write a short ad-hoc Playwright script against `npm run preview` instead (Chromium + Playwright are preinstalled; `require('playwright')`). Output goes to `e2e-output/` (git-ignored).
- `android/` and `ios/` are generated and git-ignored. Never hand-edit or commit them; native permission/manifest changes belong in `scripts/mobile.mjs` (idempotent patches).

## Verification before committing

1. `npm run lint && npm test && npm run build` must all pass (CI runs lint + tests, then builds the APK on every push).
2. For changes to recording, stats, filter or import: add or extend a unit test next to the module (`*.test.ts` beside the code; vitest `environment: 'node'`, only `src/**/*.test.ts` is collected).
3. For UI changes, smoke-check the built app in headless Chromium and say in the PR what was checked; state plainly when e2e was not re-run.

## Architecture (what matters when changing things)

Data path: provider (`tracking/providers.ts`: Web / Native / Simulated) → `lib/gpsFilter.ts` → `tracking/recorder.ts` (state machine + React hook, draft saved to IndexedDB) → `lib/activityBuilder.ts` (excursion removal, DEM elevation, `computeStats`) → `db/db.ts`.

- **One distance rule.** Live (recorder) and saved (`computeStats`) stats both use the stateful `WalkSegments` in `lib/stats.ts`. Never add a separate distance/time calculation in a page or the recorder; change `WalkSegments`/`segmentContribution` so both stay in agreement (the only intended difference: `removeExcursions` runs on save).
- **Stats are derived data.** If you change anything that alters computed stats (stats.ts, gpsFilter output counting, elevation handling), bump `STATS_VERSION` in `lib/stats.ts`; `migrateStats()` (called in `main.tsx`) recomputes every stored walk once. Tracks are never rewritten by migrations.
- **Records, goals, streaks are never stored**; they're derived from activity summaries (`lib/records.ts`). Demo/simulated walks are excluded via `countedWalks()` once a real walk exists.
- **Dexie schema** is `version(1)` in `db/db.ts`. Changing indexes/tables requires a new `this.version(n)` with an upgrade, never editing version 1.
- **Saving must be transactional with draft deletion** (`saveActivity(..., { clearDraft: true })`). A failed save must leave the draft intact and the walk paused.
- **Adding a `Settings` field:** add it to `types.ts` and `DEFAULT_SETTINGS` (`db/db.ts`); if it's an enum, add its allowed values to `ENUMS` in `db/backup.ts` so backup import accepts it. Backup import (`parseBackup`) and `.walk.json` import validate every field: keep them strict and covered by `db/backup.test.ts` / `lib/walkRecord.test.ts`.
- **File formats are a contract:** `.walk.json` (`format: "stride-walk"`, `version: 1`, `lib/walkRecord.ts`) and backup JSON (`BACKUP_VERSION`, `db/backup.ts`). Incompatible changes need a version bump and import support for the old version. Update `docs/ARCHITECTURE.md` when they change.
- **Platform checks:** use `isNative()` from `tracking/providers.ts`. Save files with `saveBlob()` / `shareBlob()` from `media/share.ts` (anchor downloads do nothing in the native WebView). Keep the screen awake with `lib/wakeLock.ts`.
- **Routing:** `HashRouter` on native/`file:`, `BrowserRouter` elsewhere; vite `base: './'` so one build serves both web and Capacitor. Use relative asset paths.
- **Studio** (`pages/Studio.tsx`, `media/videoExport.ts`, `flyover/`) is lazy-loaded; keep the encoder/Mediabunny imports out of the main chunk. Video = MapLibre frame → overlay canvas → WebCodecs H.264 → Mediabunny MP4, target 1080×1920 under 16 MB (WhatsApp Status).
- **Service worker:** `public/sw.js` has `/*__VERSION__*/` and `/*__PRECACHE__*/` markers that the `precacheManifest` plugin in `vite.config.ts` rewrites at build time. Keep those exact lines or the build throws. Map tiles are deliberately not cached.
- `maplibre-gl` is pinned to `~5.24.1` on purpose (code touches style internals); don't widen it casually.

## Code conventions

- TypeScript strict with `noUnusedLocals/Parameters`; prefix intentionally unused names with `_`.
- `react-hooks/exhaustive-deps` is an **error**. Fix dependencies properly (`useCallback`, refs) rather than disabling the rule.
- Empty `catch {}` is allowed for best-effort paths, but failures that matter go to the diagnostics log: `logWarn(area, message, err)` / `logError(...)` from `lib/diagnostics.ts`. **Never log coordinates, tile indices or walk names.**
- Pure logic lives in `lib/`, `flyover/plan.ts`, `db/backup.ts` and is unit-tested; pages stay thin. Shared UI primitives (`Sheet`, `Switch`, `Segmented`, `HoldButton`, `useSettings`, `useMapStyle`, toasts) are in `components/ui.tsx`; reuse them.
- Styling: plain CSS in `src/styles/global.css` with CSS variables (`--accent`, `--text-2`, …). No CSS framework or CSS-in-JS. Keep WCAG AA contrast and accessible roles (radios for `Segmented`, real `<button>`s, labelled switches).
- Build-time config only via `VITE_*` vars (`.env.example`); they're baked into the public bundle, so never put secrets there. `VITE_GOOGLE_CLIENT_ID` unset hides Drive buttons; Drive is web-only (Google blocks WebView sign-in), native uses the share sheet.
- No new runtime dependencies without a clear reason; the project prefers small in-repo solutions (e.g. the precache plugin instead of Workbox).

## Testing patterns

- IndexedDB tests start with `import 'fake-indexeddb/auto';` and import app modules dynamically after `vi.mock(...)` (see `tracking/recorder.test.ts`: hand-driven GPS provider with explicit timestamps; elevation mocked, so no network).
- Tests must not hit the network (tiles, OSRM, Google). Mock `lib/elevation` / `lib/routing` / the Drive fetch.
- GPS-filter and stats thresholds (`MAX_WALK_SPEED_MPS`, `SUSTAINED_WINDOW_S`, `DEFAULT_FILTER`) are tuned against `lib/pipeline.test.ts`'s synthetic sweep. Rerun it after touching them and don't loosen its assertions to make a change pass.

## Project tracking and docs

- [docs/DECISIONS.md](docs/DECISIONS.md): what Neo has decided. Read it before starting, and add an entry when Neo makes a decision.
- `docs/REVIEW.md` is the living review/fix tracker (IDs like M5, T9, G1). When you fix a listed item, update its status (✅/🟡/⬜) and the testing notes in the same PR. Pick next work from its "Action plan".
- Keep README's feature list, file map and Config table accurate when adding modules, settings or env vars. README follows a fixed section order (Features, How it works, Files, Setup, Config, Notes, License, Author); keep it.
- Walking-only is a product decision: don't reintroduce run/vehicle "mixed journeys". Legacy ones are converted to walks on migration/import.

## Git / CI

- Commit subjects are short and imperative, describing the user-visible change (e.g. "Walking only: remove mixed journeys, harden GPS jumps…").
- The APK workflow runs on every push except `**.md`-only changes; only the default branch publishes the `apk-latest` release. Signing uses repo secrets; never commit keystores.
