# SPECS: Stride subtraction

## Goal
Cut Stride down to one job: record a walk on the phone, then post its flyover to WhatsApp Status or X. Everything marked DELETE in `docs/AUDIT.md` is gone, and no stored walk is harmed.

## Why
For one person, Neo, who walks with an Android phone and posts the result. What matters most, in order: never lose a walk, the video export works, less to maintain. The phone holds real walks that have no backup yet.

## Current state
React 19 + TypeScript + Vite, wrapped by Capacitor 8, data in IndexedDB (Dexie). `AGENTS.md` has the architecture and rules. On 25 December 2026 lint, 77 tests and the build passed; `npm run e2e` failed at its second check on an outdated label.

Main files: `src/App.tsx`, `src/pages/`, `src/components/{Charts,ui}.tsx`, `src/lib/{records,routing,googleDrive,mapStyles,activityBuilder,geo}.ts`, `src/media/{walkExport,share}.ts`, `src/db/`, `scripts/e2e.mjs`, `.github/workflows/android-apk.yml`.

## Constraints
- **Stored data survives.** Don't change Dexie `version(1)`, drop a table, or delete or rewrite rows. The `routes` and `goals` tables stay, and backups still export and import them, although no screen shows them.
- **File formats stay the same:** backup version 1 and `stride-walk` version 1. Files made before this work must still import.
- **Counting stays the same.** Don't change `lib/stats.ts`, `lib/gpsFilter.ts` or `STATS_VERSION`. `bestEfforts` is still computed because the formats require it.
- **Old settings stay safe.** A saved `light` or `dark` map becomes `outdoor`, both when settings are read and when a backup is imported. Removed controls use the values in `DEFAULT_SETTINGS`, whatever was saved.
- No new dependencies.

## Scope
**In** (numbers refer to `docs/AUDIT.md`):
- Delete routes (6), goals and records (7), Google Drive (8), demo walks (10), CSV log (16), Light and Dark maps (12), the accuracy slider (17), and Studio's accent and terrain height controls (5).
- Merge Today into History as one Walks page at `/`: Start button, unfinished-walk card, list grouped by month, Import, link to Settings. `/history` redirects to `/`. The nav has two items: Walks and Record.
- A GPX file without timestamps gets a clear error, because it can no longer be saved as a route.
- Show the simulator only when `isNative()` is false.
- Make Studio's share button and messages neutral ("Share"), so they fit both WhatsApp and X. Keep the 16 MB size badge.
- CI: on the default branch without signing secrets, skip publishing and leave the existing `apk-latest` release alone.
- Fix `npm run e2e`. The MP4 export runs only with `E2E_VIDEO=1`; the JPEG check stays in the default run.
- Docs: bring `README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md` and `.env.example` in line. Reduce `docs/REVIEW.md` to the GPS jump review, the real-device tests and the latest testing notes.

**Out:**
- iOS, the service worker, and step and calorie estimates. They are frozen: leave them as they are.
- New features, visual redesign, GPS tuning, the video encoder, dependency upgrades.
- Open polish items in `docs/REVIEW.md`. They are being deleted, not done.

## Definition of done
- [ ] Nothing in `src/` imports or links to a deleted feature. `Routes.tsx`, `Progress.tsx`, `routing.ts`, `records.ts` and `googleDrive.ts` are gone, along with helpers, icons, CSS and tests that only they used.
- [ ] A test imports a version 1 backup containing walks, tracks, a route, a goal and `mapStyle: "dark"`, then exports it: the walks, tracks, route and goal are all still there, and the map is `outdoor`.
- [ ] A test shows that saved `light` and `dark` settings read back as `outdoor`.
- [ ] `npm run e2e` passes in its default mode: record, save, open the walk, preview the flyover, export a JPEG, reload.
- [ ] `E2E_VIDEO=1 npm run e2e` has been run once on the final code and the MP4 checks pass.
- [ ] A build of the default branch without secrets can't delete or replace `apk-latest`.
- [ ] All tests pass: `npm test`
- [ ] Lint and build are clean: `npm run lint && npm run build`
- [ ] One PR is open against `main` with one commit per cut, passing CI, not merged.

## How to verify
- Tests: `npm test`
- Lint and build: `npm run lint`, `npm run build`
- End to end: `npm run build && npm run e2e`
- With video: `npm run build && E2E_VIDEO=1 npm run e2e`. This took about 56 minutes in a sandbox, so start it in the background once the code is final.
- Manual check: at a phone-sized viewport, open Walks, Record, a walk, Studio and Settings, with no page errors.

Map tile hosts may be blocked in the sandbox. The app then falls back to Relief, which is expected.

## Assumptions
- Neo's phone runs Android, since CI builds only an APK. Neo named where the videos are posted rather than the recording platform, so iOS and web are frozen, not deleted.
- The rows Neo was not asked about directly (5, 9, 10, 12, 16, 17, 23) are cut on the evidence in the audit. Each has its own commit, so any one can be reverted.
- `.walk.json` stays, because the outstanding phone tests use it.
