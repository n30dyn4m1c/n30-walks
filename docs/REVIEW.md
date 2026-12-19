# Stride code review and fix tracker

A full review of the app: bugs, reliability risks, best-practice gaps and UI/UX.
Each item has a status so work can continue across sessions.

**Status key:** ✅ done · 🟡 partly done · ⬜ open

- **Reviewed at:** `4f7b596`.
- **First fix round:** PR #5, merged as `4182674`.
- **Second fix round:** action-plan steps 1–4 (M2, M3, M4, M8, M9, M10, the accessibility batch and the recording UX).
- **Third fix round:** action-plan step 5 (M7, M6), plus GPX dedupe and the split-pace guard.
- **Fourth fix round:** action-plan step 6 (T6 ESLint, T5 diagnostics log, T7 Mediabunny migration and `maplibre-gl` pin).
- **Fifth round (walking only):** mixed journeys (run / vehicle) removed; [GPS jump review](#gps-jump-review) with fixes G1–G7; walk records (`.walk.json`, GPX with pause segments, CSV log) and opt-in Google Drive saving.
- **Sixth round (pocket mode):** T9 for screen-off recording: no UI work while the page is hidden.
- **How to continue:** pick the next ⬜ item from the [action plan](#action-plan) and change its status here in the same PR as the fix.

---

## Overall health

The structure is clean: pure, unit-tested modules for the GPS filter, stats and flyover camera plan; a small observable recorder; and one overlay renderer shared by preview, MP4 and JPEG. TypeScript runs in strict mode. The frame-by-frame WebCodecs export is the right design.

The weak spots were where the layers meet (recorder ↔ stats, recording ↔ storage, web ↔ native). The worst of those are fixed (round 1). What remains is mostly medium-priority robustness, accessibility and UX polish.

---

## GPS jump review

Round 5 reviewed every path a fix takes: provider → `GpsFilter` → recorder → `stats` → saved walk. The filter itself was already sound against one-off spikes, short bursts, coarse first fixes and signal gaps (its tests still pass unchanged). The jumps that remained came from what a forward-only filter cannot know, and from how its output was counted.

### Root causes and fixes

| ID | Root cause | Where | Fix | Status |
|---|---|---|---|---|
| G1 | **Confirmed jumps were counted as distance.** When three consistent fixes disagree with the prediction, the filter re-seeds there and emits a point. That is right when the old position was wrong, but the segment *to* that point was then summed as walking: a bad anchor or a multipath cluster added tens of metres and could set a fake best effort. | `stats.ts` | `isJump()`: a segment that needs more than `MAX_WALK_SPEED_MPS` (4 m/s) after allowing for both points' position error counts no distance or moving time. Its length is reported as `stats.gps.skippedM`. | ✅ |
| G2 | **Multipath excursions.** In street canyons and under trees, a phone can report a run of fixes 30–80 m off with a *good* accuracy figure. Because they agree with each other, the glitch confirmation accepts them, and the track draws an out-and-back spike. | `stats.ts`, `activityBuilder.ts` | `removeExcursions()` runs on save: a jump out and a jump back within 90 s, no pause inside, and a plausible walking bridge between the points either side → the excursion points are dropped. Counted in `stats.gps.excursions`. Conservative: never touches the first or last stretch. | ✅ |
| G3 | **Faster-than-walking movement counted** (the reason "mixed journeys" existed). With the recording left on in a bus, the walking filter alternates between lagging behind (slow, plausible segments) and re-seeding with a jump, so about a sixth of the ride (560 m of 3.3 km in the test) was counted as walking. | `stats.ts` | `WalkSegments` also skips segments while the **net** displacement over the last 20 s (jumps included) is faster than walking. An out-and-back glitch nets to nothing and doesn't trip it. Measured: 3.3 km bus ride → walk counted within 2.4% of the true 1.68 km. | ✅ |
| G4 | **Segments with zero duration added distance with no time** (duplicate timestamps from a provider). | `stats.ts` | Counted as skipped. | ✅ |
| G5 | **Start of a walk could drop fixes.** `start()` re-stamped the seed fix to the app clock, so every later fix whose device timestamp was behind that clock was rejected as stale (seconds of fixes with a GPS-time vs system-clock offset, common with native location times). | `recorder.ts` | The seed keeps its own timestamp and the walk starts then. Regression test: 5 s clock lag → 0 rejected fixes (5 before). | ✅ |
| G6 | **No visibility into GPS quality.** Device testing had nothing to compare. | `stats.ts`, `Activity.tsx` | `stats.gps`: median accuracy, signal gaps, skipped distance, excursions removed. The walk page shows it ("551 GPS points · ±4 m typical · 85 m of GPS jumps not counted"). | ✅ |
| G7 | Live and saved stats must agree (H1). | `recorder.ts`, `stats.ts` | One stateful rule (`WalkSegments`), fed in order by both; it only looks backwards. The one intended difference: excursions are removed on save, so a saved walk can be a few metres shorter than the live figure after an excursion. | ✅ |

`STATS_VERSION` is now 3, so stored walks are recomputed once on launch with G1, G3 and G4. Their tracks are not rewritten (G2 applies to new saves and imports).

### Tuning data

The pipeline test (`src/lib/pipeline.test.ts`) feeds synthetic walks through filter → excursion removal → stats.

| Scenario | Result |
|---|---|
| 144 noisy 3 km loops: 12 seeds × noise 3/5/8 m × 1.0–2.6 m/s, 1% wild fixes | 0 false excursions. Skipped distance ≤ 50 m (≤ 1.7%), only at 8 m noise, mostly the first re-anchor |
| 15 s multipath cluster 60 m off, reported ±8 m | Filter alone draws a 65 m spike; saved track max offset 4 m; distance within 3% |
| Walk 560 m, bus 3.3 km, walk 1.12 km, recording on | 1.72 km counted (true 1.68 km); walking pace kept |
| An earlier, simpler per-segment cap (4 m/s on raw segment speed) | Rejected: points 2–3 s apart with ±4 m jitter read as 4–5 m/s, so 10–300 m per 3 km was wrongly dropped at brisk pace |

### Residual risks

- **Real multipath is messier than the synthetic cluster.** An excursion longer than 90 s, or one that drifts back slowly instead of jumping, is kept. Its distance still mostly doesn't count (G1 and G3), but the line shows on the map.
- **A one-way jump costs up to 20 s of walking** (~28 m) right after it: the net-speed window still includes the jump.
- **The first ~15 s of a ride can count** before the sustained rule has enough history. A bus crawling in traffic below 4 m/s counts as walking.
- **Brief running above 4 m/s is not counted.** That is intended for a walking-only app.
- **The filter's tuning comes from simulation.** `accelNoise`, `confirmFixes` and `startAccuracyM` have not been checked against recorded device traces.
- **Doppler speed is unused.** Native and most web providers report `speed`; using it to confirm or reject jumps needs real traces first.

### Real-device tests (recommended)

1. **Urban canyon:** walk 20 minutes between tall buildings, Android native build, screen off. Check the map for spikes and the GPS line for excursions or skipped distance.
2. **Tree cover / park:** same, under dense canopy.
3. **Start indoors, walk out:** start at a window, walk outside within a minute. Is the first stretch anchored correctly? How much is "not counted"?
4. **Forgotten stop:** walk, ride a bus or car for 5+ minutes with the recording on, walk again. Expect only the walking to count.
5. **Tunnel or underpass gap:** expect one "signal gap" and a straight line, with no extra distance beyond the straight line.
6. **Clock offset:** set the phone's time manually 1 minute ahead, record 5 minutes. No fixes should be rejected after the start.
7. **Raw traces for tuning:** export the `.walk.json` from each test and share it. Filter tuning should be checked against these.

---

## Critical

| ID | Issue | Status |
|---|---|---|
| C1 | **GPS gaps created fake PRs and wrong pace.** A segment with `dt > MAX_GAP_S` added distance but no moving time, giving e.g. a "fastest 1 km" of 2:23. | ✅ Gap segments now credit at most `d / MOVING_SPEED_MPS` seconds (`segmentContribution()` in `src/lib/stats.ts`). `STATS_VERSION = 2` plus `migrateStats()` recompute stored walks once on launch. |
| C2 | **Saving could lose the walk.** `finish()` deleted the draft in `finally`, even when the save failed. | ✅ The draft is deleted in the same Dexie transaction as the save (`saveActivity(…, { clearDraft })`). On failure the walk stays paused with GPS on, ready to retry. |
| C3 | **Starting a walk overwrote an unfinished draft.** | ✅ `recorder.start()` refuses while a draft exists. Record shows the shared `DraftCard` (Resume / Save / Discard). |

## High

| ID | Issue | Status |
|---|---|---|
| H1 | **Live stats disagreed with saved stats.** Movement while paused counted live only; `resumeDraft` reset moving time and ignored `pausedAt`; finishing while paused made elapsed time shorter than moving time. | ✅ One shared `segmentContribution()` rule; `trackTotals()` restores drafts; pauses are clipped to the track (`pausedWithin`); paused drafts resume paused. |
| H2 | **Elevation fetch had no timeout, and failed tiles were cached for the whole session.** | ✅ 8 s per-tile timeout in `src/lib/elevation.ts`; failures are evicted from the cache; `enrichElevation()` fills elevation in later. |
| H3 | **Studio's elevation backfill updated the track but not the stats.** | ✅ Studio and the Activity page both call `enrichElevation()`, which recomputes stats in a transaction. |
| H4 | **Download buttons did nothing in the native WebView; share errors were hidden.** | ✅ `saveBlob()` in `src/media/share.ts` uses the share sheet on native. Real share errors are now thrown instead of being reported as "cancelled". |
| H5 | **Web storage could be evicted** (no `storage.persist()`). | ✅ Persistence is requested after the first save. Settings shows the protection status, a Protect button and the last backup date. |
| H6 | **Export reliability:** no wake lock, export kept running after leaving Studio, no file-size check, offscreen-map WebGL leak on timeout, 20 MB base64 string over the native bridge. | ✅ `keepAwake()` (`src/lib/wakeLock.ts`); abort on unmount; re-encode once if the file is over 16 MB, plus a size badge; map destroyed on style timeout; native writes in 768 KB chunks into a cleared `exports/` cache dir. |
| H7 | **The recorder had no integration tests.** | ✅ `src/tracking/recorder.test.ts` (fake-indexeddb, hand-driven GPS). Running e2e in CI is still open: see T2. |

## Medium

| ID | Issue | Where | Fix | Status |
|---|---|---|---|---|
| M1 | Overlapping `acquire()` calls leaked GPS watchers. | `recorder.ts` | Generation token. | ✅ |
| M2 | **"Default map" setting is ignored.** `useState(settings.defaultMapStyle)` captures `DEFAULT_SETTINGS` before the live query resolves. | `Record.tsx`, `Activity.tsx`, `Routes.tsx` | Adopt the setting once it loads, like Studio's `hydrated` ref, or load settings before the first render. | ✅ `useMapStyle(settings)` in `ui.tsx` adopts the saved default once loaded, unless the user already picked a style. |
| M3 | **Studio `patch()` writes settings from inside a `setCfg` updater**, on every slider `input` event. | `Studio.tsx` | Debounce the save (~300 ms) outside the updater. `updateSettings` is already transactional. | ✅ Debounced 300 ms outside the updater; a pending save is flushed when leaving Studio. |
| M4 | **Routes page redraws the map on every render**, including each keystroke in the name field. `useEffect(() => draw(...))` has no dependency array. | `Routes.tsx` | Add real dependencies. | ✅ |
| M5 | **Map fallback is incomplete:** it only triggers before the style loads; Relief is blank offline; `styleReady()` reads the private `style._loaded`. | `MapView.tsx`, `mapStyles.ts` | Handle later tile errors; show an "offline, recording unaffected" hint; pin `maplibre-gl` to `~5.24`. | 🟡 `maplibre-gl` is pinned to `~5.24.1` (round 4). Tile-error handling and the offline hint are still open. |
| M6 | **Service worker:** fixed cache name means old chunks pile up; nothing is precached, so the lazy Studio chunk fails offline. | `public/sw.js` | Build-time precache manifest (e.g. `vite-plugin-pwa` / Workbox `injectManifest`) with a hashed cache name. | ✅ A small build plugin (`precacheManifest` in `vite.config.ts`, no new dependency) writes every `dist/` file and a content hash into `sw.js`. Each deploy gets its own `stride-shell-<hash>` cache; old ones are deleted on activate. Offline navigations get the cached shell; HTML responses for missing files are never cached. A `vite:preloadError` handler in `main.tsx` reloads once when an open tab asks for a chunk from an older deploy. |
| M7 | **Backup import isn't validated**; a malformed file crashes pages later. | `db.ts` `importBackup` | Check version and shape; only import tracks for activities that exist. | ✅ `parseBackup()` in `src/db/backup.ts` rejects non-JSON, non-Stride, unknown and newer versions with a clear message; skips malformed records; keeps only well-typed settings (enums checked) and never imports `statsVersion` or `lastBackupAt`. A walk is imported only with a valid track (in the file or already on the device); orphan tracks are dropped. Walks from an older `STATS_VERSION` are recomputed. The toast reports skipped records. Tests in `src/db/backup.test.ts`. |
| M8 | **Demo and simulated walks count toward PRs, goals and streaks**; there is no way to remove only demo walks. | `records.ts`, `Home.tsx`, `Settings.tsx` | Exclude `demo`/`simulated` sources by default; add a "Remove demo walks" button. | ✅ `countedWalks()` drops demo and simulated walks from records, goals, streaks and totals once a real walk exists (until then they stand in, so demo data still shows). Progress says how many were left out. Settings has "Remove demo walks". |
| M9 | **The privacy claim is broader than the behaviour.** Route planning sends waypoints to `routing.openstreetmap.de`; map tiles reveal the area to OpenFreeMap, CARTO, Esri and AWS. | README, Settings | One line in Settings → Your data listing these services. | ✅ |
| M10 | **CI publishes `apk-latest` from every branch.** | `.github/workflows/android-apk.yml` | Publish only from the default branch; upload an artifact elsewhere. | ✅ Every build uploads an artifact; only the default branch publishes `apk-latest`. |

## Lower

| Issue | Status |
|---|---|
| Split elevation delta used `?? 0`, giving ±1000 m deltas when elevation was partly missing. | ✅ |
| Draft write errors were unhandled rejections. | ✅ Now shown as a banner (`draftError`). |
| Wake lock was re-requested without checking the old one. | ✅ |
| JPEG result label always said 1080×1920. | ✅ |
| `keepScreenOn: true` is the default on native too, where it isn't needed. Default it to off when `isNative()`. | ✅ |
| Importing the same GPX twice creates duplicates. Dedupe on `startedAt` plus distance. | ✅ `findDuplicateActivity()` (start within 2 s, distance within 5%); a repeat import opens the existing walk. |
| `NativeProvider` calls `window.confirm` inside the location callback; it can fire repeatedly. | ✅ Removed; the Record screen's denied card has "Open settings" (`openLocationSettings()`). |
| A gap segment can still make a split with tiny duration; guard `fastest / sp.paceSPerKm` in `Activity.tsx` against 0/NaN. | ✅ Splits with no real pace show "–" and are left out of the bar scale. |

---

## Best-practice gaps

| ID | Area | Recommendation | Status |
|---|---|---|---|
| T1 | One source of truth for stats | Shared segment rule between recorder and `computeStats`. | ✅ |
| T2 | Tests in CI | Add `npm run e2e` to CI. It works headless but needs tile hosts reachable; it is very slow when they're blocked. | ⬜ |
| T3 | Write path | Save + draft delete is transactional; `recomputeAllActivities` uses one transaction. | ✅ |
| T4 | Schema evolution | `STATS_VERSION` / `migrateStats` added; backups carry `BACKUP_VERSION` and newer files are refused (M7). | ✅ |
| T5 | Diagnostics | Many `catch {}` blocks hide failures. Add a small IndexedDB log ring buffer and a "Copy diagnostics" button in Settings, for device testing. | ✅ `src/lib/diagnostics.ts`: a 300-entry ring buffer in its own `stride-logs` IndexedDB (a logging failure can't touch walks), plus global `error` / `unhandledrejection` handlers. Logged: save and draft failures, GPS provider errors (once per change), wake-lock refusals, terrain-tile and routing fallbacks, elevation backfill, Studio settings save, image/video export failures, SW registration, stats migration. No coordinates, tile indices or walk names are logged. Settings → Diagnostics has Copy diagnostics (clipboard, or a .txt via `saveBlob` when there is no clipboard) and Clear log. The footer shows the build (`version+commit`). Tests in `src/lib/diagnostics.test.ts`. |
| T6 | Lint | There's no ESLint config, although `eslint-disable` comments exist. Add `eslint` with `react-hooks`; it would catch M2, M4 and stale closures. | ✅ `eslint.config.js` (flat config: `@eslint/js`, `typescript-eslint`, `react-hooks` with `rules-of-hooks` and `exhaustive-deps` as errors). `npm run lint` runs in CI before the unit tests. Fixes it found: Activity and Record map draw functions are now `useCallback`s with real dependencies (changing the route colour now redraws), `any` removed from backup parsing, `main.tsx` and `vite.config.ts` (now `vitest/config`'s `defineConfig`). |
| T7 | Dependencies | `mp4-muxer` is deprecated (migrate to `mediabunny`). Pin `maplibre-gl` to `~5.24` (see M5). | ✅ `videoExport.ts` keeps its own `VideoEncoder` (codec probing, back-pressure, re-encode pass) and muxes through Mediabunny's `EncodedVideoPacketSource` into a fast-start `Mp4OutputFormat`; adds are chained so packets stay in decode order, and a failed pass cancels the output. `maplibre-gl` pinned to `~5.24.1`. |
| T8 | Platform layer | Platform checks are scattered (`isNative()`, `Capacitor.isNativePlatform()`, `window.Capacitor`). Create one `platform.ts` (saveFile, shareFile, keepAwake, openSettings). `saveBlob` and `keepAwake` are a start. | 🟡 |
| T9 | Performance | The recorder ticker re-renders the whole Record page 4×/s. `drawLive` re-uploads the full path on every fix. Split `now` into its own store; append to the GeoJSON source in batches. | 🟡 Pocket mode (round 6): while the page is hidden (screen off, app in the background) the recorder keeps filtering, counting and saving the draft, but stops the 250 ms UI clock and doesn't notify listeners; one catch-up render on return. Record and Home stop watching the draft while a walk runs (each 5 s draft save used to re-read the whole track and re-render the page). The live line is re-uploaded only when the track grows, not on every fix; the position dot updates on its own. Still open while the screen is on: `now` in its own store (the visible page still re-renders 4×/s) and incremental GeoJSON appends. |
| T10 | Tile licensing | Check Esri World Imagery and CARTO terms before any public release. | ⬜ |

---

## UI/UX improvements

### Recording (highest leverage)
- ✅ **Location denied or unavailable:** show a card with "Open settings" and "Try again" instead of a spinner that never ends.
- ✅ **GPS signal meter** (Searching → Weak → Ready) and an option to "Start anyway".
- ✅ **Hold-to-finish** (~0.8 s) so a pocket tap can't open Finish (`HoldButton`; a tap shows a hint, keyboard opens it directly).
- 🟡 Replace `confirm()` for Discard with an Undo toast. `confirm()` is gone: Discard now needs a second tap in the sheet. A true Undo would need the draft kept until the toast expires.
- ✅ **Stats layout:** make Distance and Time the largest; label current pace "Now" or put it behind a tap.
- ✅ **Auto-pause wording:** change to "Stopped · moving time paused".
- ✅ **Web lock-screen banner:** show it once as a tip, then a "GPS was off for N min" notice after returning.
- ✅ **Following a route:** show "x km to go" and an "Off route" chip when more than 40 m from the line.
- ✅ **Haptics** on pause and resume (`navigator.vibrate`, so Android only), on going off route, and when a hold completes.
- ✅ **Recording pill** on other screens (time · distance) while a walk is in progress.
- ✅ Unfinished-walk card on Today and Record, with distance, duration and paused state.
- ✅ Save failure message says the walk is safe and paused.

### Activity page
- ⬜ First-open summary: new PRs, and how much this walk moved goal progress.
- ⬜ Colour-blind-safe pace ramp; legend with real pace values.
- ⬜ Show the elevation profile with gaps instead of hiding it when any point lacks elevation.
- ⬜ Replace "N GPS points · source" with a GPS quality line (accuracy, number of gaps).
- ⬜ Delete through a sheet with Undo.

### Studio
- ⬜ Sticky bottom export bar (Image / Video → progress → Share / Save).
- ⬜ Start paused when `prefers-reduced-motion` is set.
- ✅ Size badge (WhatsApp-ready / Over 16 MB / Not H.264) and "keep this screen open" hint.
- ⬜ Estimate export time from the first 30 frames and show it before starting.
- ⬜ Hide stat toggles that have no data.

### Navigation, Home, Settings
- ⬜ Home goal: a carousel or "primary goal" when there are several; label the implicit 20 km/week goal as a suggestion.
- ✅ Settings: last backup date, storage protection, "Saved · recalculated N walks".
- ✅ Settings: "Remove demo walks" (M8), privacy note (M9).
- ⬜ Settings: GPS accuracy as Strict / Balanced / Lenient.

### Accessibility
- ✅ Remove `user-scalable=no` from `index.html` (blocks zoom, WCAG 1.4.4).
- ✅ `--text-3: #6f7c75` is ~4.1:1 on `--bg-elev`. Raise it to ~`#8a978f` for AA contrast.
- ✅ `Sheet`: move focus into the dialog, trap focus, return focus on close, add `aria-labelledby`. Or use `<dialog>`.
- ✅ Clickable `div` cards (route cards in `Routes.tsx`, goal cards in `Progress.tsx`) should be `<button>` elements. Also added a global `:focus-visible` ring.
- ✅ `Switch` without `label` in Settings and Routes: associate the visible text.
- ✅ `Segmented` uses `role="tab"` without tab panels: use `radiogroup`/`radio` or `aria-pressed`. `StylePicker` swatches need `aria-pressed`.
- ✅ Screen-reader announcement every km (or mile) while recording.

---

## Action plan

Next suggested order (all ⬜ items above):

1. ~~M2 default map style, M4 Routes deps, M3 debounce.~~ Done.
2. ~~Accessibility batch (viewport, contrast, Sheet focus, buttons, labels).~~ Done; km announcements still open.
3. ~~M8 demo exclusion + "Remove demo walks"; M9 privacy note; M10 CI branch gating.~~ Done.
4. ~~Recording UX: GPS-denied card, hold-to-finish, recording pill, route remaining / off-route.~~ Done (Discard Undo toast still partial).
5. ~~M7 import validation; M6 precaching service worker.~~ Done, plus GPX dedupe and the split-pace guard.
6. ~~T6 ESLint; T5 diagnostics log; T7 Mediabunny migration.~~ Done, plus the `maplibre-gl` pin.
7. M5 map tile errors and offline hint; T9 recorder re-render / `drawLive` batching. T9's screen-off part is done (round 6); the screen-on part is open.
8. Studio sticky export bar and remaining polish.

---

## Testing notes

### Verified
- `npm test` passes: 42 tests (round 2 added the demo/simulated exclusion test), including the recorder integration tests and the gap, pause and parity stats tests.
- `npm run build` passes.
- `npm run e2e` passes end to end (all checks), run in a sandbox with map and terrain hosts blocked:
  - home; web-GPS record → save; simulated 1.6 km loop (recorded 1.67 km); splits; elevation profile.
  - JPEG export (720×1280).
  - MP4 export: H.264, 720×1280, 30 fps, 300 frames, exactly 10 s, 5.9 MB.
  - Fastest-1 km PR computed; history persists across reload; planned route saved.
  - The video took ~56 min here (software WebGL, ~11 s per frame); on a phone or desktop it is minutes.
- 🟡 The same run logged two non-fatal console errors: `Failed to load module script … MIME type "text/html"`. A JS chunk request got the HTML fallback instead, most likely a chunk from an older build. M6 now keeps HTML out of the asset cache and reloads once on `vite:preloadError`; not re-confirmed with a full e2e run.

- Round 3: `npm test` passes (52 tests, including backup parsing/import and GPX dedupe). Browser check of the built app (`vite preview`, headless Chromium): the SW precaches 19 files under a hashed cache, `/history` loads offline after a reload, and the lazy Studio chunk is served offline. Importing a newer-version backup shows the update message; a backup with a malformed walk reports "skipped 1 damaged record"; importing the same GPX twice opens the existing walk. No page errors.

- Round 2 browser smoke test (headless Chromium): default map adopted on Routes, `Segmented` exposes radios, switches are labelled, `Sheet` takes, traps and returns focus, demo walks stand in then are removed by "Remove demo walks", zoom allowed, no page errors. The full `npm run e2e` was not re-run (the video export takes ~1 h here); its selectors were updated for `role="radio"` and its PR check now expects the simulated walk to be excluded.

- Round 2 recording smoke test (headless Chromium): denied-location card with Try again; signal meter; following a planned route shows "to go" and an "Off route" warning after moving 300 m away; a tap on Finish only hints, a 1 s hold opens it; the recording pill shows on History and leads back to Record; Discard needs two taps. The e2e `finishWalk` now opens Finish with the keyboard.

- Round 4: `npm run lint` clean; `npm test` passes (63 tests, including the diagnostics ring buffer and report format); `npm run build` passes. Mediabunny pipeline checked in headless Chromium with the same encoder → muxer code: H.264 (`avc1.42c01f`), 720×1280, 60 frames, exactly 2.0 s, and Mediabunny reads the file back. Settings smoke test on the built app: an unhandled rejection is logged and Copy diagnostics puts the report on the clipboard. The full `npm run e2e` (~1 h video export here) was not re-run.
- Round 5: `npm run lint` clean; `npm test` passes (76 tests: pipeline sweep, jump/ride/excursion stats, recorder clock lag, walk records, CSV, GPX export, legacy mixed-journey migration, Drive client against a fake Drive). `npm run build` passes. Browser check of the built app with a test Drive client ID and Google sign-in and Drive mocked (headless Chromium): Drive backup uploads the backup JSON and CSV log; "Save to Google Drive" uploads the GPX and `.walk.json`; both files download; re-importing the record finds the existing walk, and after deleting it restores it; a two-segment GPX import restores one pause; the Record screen shows only "Start walk"; no page errors. The full `npm run e2e` was not re-run (the video export takes ~1 h here).

- Round 6: `npm run lint` clean; `npm test` passes (77 tests; new recorder test: 10 minutes of fixes with the page hidden → 0 listener notifications and no UI timer (600 notifications before the change), distance and draft saves carry on, one catch-up on return). `npm run build` passes. Browser check of the built app (`vite preview`, headless Chromium, simulated walk at 30×, page visibility forced to hidden for 4 s): 0 DOM mutations in the stats panel while hidden, the time and distance catch up on return, no page errors. A real-GPS (emulated) walk interrupted by a reload shows the Unfinished-walk card on Record and Home, not during the walk, and Resume works. The full `npm run e2e` was not re-run (the video export takes ~1 h here).

### Needs a real device
1. Native share-sheet save of backup, GPX and MP4 on Android and iOS, including the chunked `appendFile` writes on Android.
2. Android background tracking over 30+ minutes with the screen off (Doze, aggressive vendor ROMs). This may need a battery-optimisation prompt. Also confirm that the WebView reports `document.visibilityState === 'hidden'` with the screen off (round 6 pocket mode depends on it; if it doesn't, behaviour is as before, not worse), and compare battery drain per hour before and after round 6.
3. iOS: background-geolocation callbacks reaching WKWebView JS while locked; WebCodecs H.264 encoding in the Capacitor WKWebView; memory during a 1080p export.
4. MP4 re-encode path on a phone whose hardware encoder overshoots the bitrate. Confirm the output is under 16 MB and posts to WhatsApp Status unchanged.
5. Wake lock during a long 1080p export.
9. A full Studio MP4 export with the Mediabunny muxer posted to WhatsApp Status (round 4 verified the muxer only in headless Chromium).
10. Copy diagnostics in the native WebView: clipboard access, or the .txt fallback through the share sheet.
6. Finishing a walk offline (airplane mode): saves quickly; elevation fills in later when online.
7. Safari on iOS without home-screen install: storage protection status.
8. Hold-to-finish with a gloved or wet finger, and the off-route vibration, on a real walk. Check that 40 m is a sensible off-route threshold in town.
9. The GPS jump tests in [Real-device tests](#real-device-tests-recommended).
10. Google Drive sign-in on Android Chrome and iOS Safari (popup), and the installed PWA, with a real client ID.

### Assumptions
- `android/` and `ios/` are generated by `scripts/mobile.mjs`, so the plugin's merged manifest wasn't inspected. The review assumes it declares `foregroundServiceType="location"`.
- The app is personal-use only: no multi-user or server scope.

### Open questions for the owner
- **Gap policy:** implemented as "count the distance, credit time at the slowest moving speed". Change this if you'd rather exclude gap distance entirely.
- M8 is implemented as "demo/simulated walks count only until the first real walk". Say if you'd rather they never count.
- Is the web/PWA build a real target for pocket tracking, or a demo? This decides how much effort goes into the web lock-screen UX.
- Round 5 open points (walking-only thresholds, legacy mixed journeys, Drive behaviour, licence) are listed in the round-5 pull request.
