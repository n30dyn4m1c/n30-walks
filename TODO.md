# TODO: Stride subtraction

_Claude Code keeps this file updated. Read it first in every session._

## Status
**Current milestone:** M1
**Last updated:** 25 December 2026
**Blockers / questions for the user:** none for the code. Neo's phone steps (P) are open.

## Milestones

### P: protect the walks (Neo, on the phone and GitHub)
Not a blocker for M1–M4. **Don't uninstall Stride until the backup has been checked.**
- [ ] In Stride: Settings → Export backup → save to Drive or Files. If no share sheet opens, stop: the installed version is too old to export, so the walks need to be copied off another way first.
- [ ] Check the copy: on a computer, run `npm install && npm run build && npm run preview`, open the address, then Settings → Import backup. The number of walks must match the phone.
- [ ] Create the signing key and add `ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` as repository secrets (README → Android APK from CI). Store the key file and password somewhere safe.
- [ ] Merge the subtraction PR. Check that the build log says "Signing with the key from repository secrets".
- [ ] Export a fresh backup, uninstall Stride, install the new APK, import the backup, and compare the number of walks.
- [ ] At the next update, confirm that the APK installs over the old one and the walks are still there.

### M1: safety net first
- [ ] Add the backup round-trip test from SPECS.md (walks, tracks, route, goal). Leave the map-style part for M3.
- [ ] Fix the outdated GPS label in `scripts/e2e.mjs`; put the MP4 export behind `E2E_VIDEO=1`
- [ ] CI: publish `apk-latest` only when the build is signed with the stable key
- [ ] Verify: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`

### M2: delete features (one commit each)
- [ ] Google Drive: module, test, buttons, `VITE_GOOGLE_CLIENT_ID`
- [ ] Routes: page, `lib/routing.ts`, following a route in Record and the recorder, "Save as route", GPX files without timestamps, `VITE_ROUTING_URL`
- [ ] Goals and records: Progress page, `lib/records.ts`, PR badges, goal ring, streaks, unused charts
- [ ] Demo walks: `seedDemoData` and its buttons. Keep the generators that the simulator and tests use
- [ ] CSV walk log
- [ ] Verify: remove deleted screens from the e2e script, then `npm run lint`, `npm test`, `npm run build`, `npm run e2e`

### M3: simplify what stays
- [ ] One Walks page; `/history` redirects; two nav items
- [ ] Maps: remove Light and Dark; old saved values become `outdoor`; extend the backup test and add the settings test
- [ ] Remove the accuracy slider and Studio's accent and terrain height controls; use the defaults
- [ ] Simulator only when not native; neutral share wording in Studio and `media/share.ts`
- [ ] Verify: `npm run lint`, `npm test`, `npm run build`, `npm run e2e`, then the manual check in SPECS.md

### M4: docs and final check
- [ ] Remove leftovers: unused CSS, icons, exports, types and settings fields that no stored data or file format needs
- [ ] Update README, AGENTS.md, ARCHITECTURE.md and `.env.example`; reduce REVIEW.md; remove the README roadmap
- [ ] In AGENTS.md, replace "Pick next work from its Action plan" with the zero-tinkering lock from `docs/AUDIT.md`
- [ ] Verify: every check in SPECS.md, including one `E2E_VIDEO=1` run
- [ ] Open the PR: lines before and after, bundle size before and after, what was not tested

### After merge: zero-tinkering lock (Neo)
- [ ] 5 real walks recorded with the screen off and posted. Rules and pass marks are in `docs/AUDIT.md`

## Progress log
<!-- Append one short entry per work block: what was done, what was verified, what's next. Newest at the bottom. -->
- 25 December 2026: audit written. Baseline: lint clean, 77 tests pass, build passes (JS: main 500 kB, Studio 160 kB, MapLibre 1,054 kB), `src/` is 8,170 lines including tests and CSS. e2e fails on the GPS label.

## Decisions
<!-- Non-obvious choices made during the run, each with a one-line reason. -->
- Routes and goals data stay in the database and backups: removing a screen must not erase what someone saved.
- Studio's length and quality choices stay: the 1080p export has not been timed on the phone, and 720p is the fallback.
