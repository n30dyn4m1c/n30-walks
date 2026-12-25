# Stride subtraction audit

5-step review (question, delete, simplify, accelerate, automate last) of `73d0a1a`, 25 December 2026.
The plan that carries it out is in [`SPECS.md`](../SPECS.md) and [`TODO.md`](../TODO.md).

## Phase 0: baseline

- **Target outcome:** record a walk on the phone, then post its flyover to WhatsApp Status or X.
- **Compression target:** surface area. Five tabs become two (Walks, Record), and five ways to export a walk's data become three (backup, GPX, walk record).
- **What the owner uses:** of the four large optional features, only the 3D flyover / Status was used on real walks in the last month. Route planning, goals and records, and the Google Drive buttons were not.

What the repo shows:

| Finding | Evidence |
|---|---|
| **Updating the app deletes the walks.** No signing key is set, so each APK has a different key. Android then refuses the update until the app is uninstalled, which erases its database. The real walks on the phone have no backup. | Warning in the 19 December build of `main`: "No signing secrets set; using a throwaway debug key" |
| **Six review rounds, no recorded phone test.** All 17 PRs landed in four weeks, and the "Needs a real device" list has no results. | `docs/REVIEW.md` |
| **The end-to-end test is broken and nobody noticed.** It fails at its second check because it waits for "GPS ±6 m" and the screen now says "GPS ready ±6 m". The wording changed on 24 November; every later round says the full run was skipped. | Run on 25 December; commit `1e31ead` |
| **The Drive buttons can't reach the phone's walks.** They exist only in the web build, whose storage is separate from the Android app's. | `src/lib/googleDrive.ts`, README |

## Phase 1: subtraction table

**Owner** is who the requirement traces to. The original prompts are not in the repo, so "Self" means the requirement came from Neo's own project with no outside person or technical limit behind it. Correct any that are wrong.

| # | Item | Owner and original reason | Verdict | Simplest surviving version |
|---|---|---|---|---|
| 1 | GPS recording, filter, crash-safe draft | Self: accurate walks, none lost | KEEP | Unchanged |
| 2 | Walk page: map, stats, splits, elevation | Self: see the walk | KEEP | Without PR badges and "Save as route" |
| 3 | Flyover MP4 | Self: post walks. This is the product | KEEP | Unchanged pipeline; share wording that fits X too |
| 4 | Status JPEG | Self: a quick post without a video export | KEEP | Unchanged |
| 5 | Studio accent colour and terrain height controls | Self (perfectionism) | **DELETE** | |
| 6 | Route planning, loop finder, route following | Self (curiosity): unused in the last month | **DELETE** | |
| 7 | Goals, records, streaks, trends | Self (habit from fitness apps): unused | **DELETE** | |
| 8 | Google Drive sign-in and uploads | Self: off-device copies. The Android share sheet already does this | **DELETE** | |
| 9 | Today page, separate from History | Self (habit): mostly goals and streaks | **DELETE** | One Walks page: Start, unfinished walk, list |
| 10 | Demo walks | Self: something to show on an empty first run. Real walks exist now | **DELETE** | |
| 11 | GPS simulator | Technical: tests need GPS without walking | KEEP | Hidden in the native app |
| 12 | Light and Dark map styles | Self (perfectionism) | **DELETE** | Outdoor, Satellite, Relief (offline fallback) |
| 13 | JSON backup and import | Technical: the only copy outside the phone | KEEP | Unchanged format |
| 14 | GPX import and export | Self: other apps can read it | KEEP | Unchanged |
| 15 | `.walk.json` walk record | Technical: raw traces for GPS tuning | KEEP | Unchanged format |
| 16 | CSV walk log | Self (curiosity): the backup holds the same data | **DELETE** | |
| 17 | GPS accuracy slider | Self (anxiety): the filter already gates bad fixes | **DELETE** | Fixed at the ±35 m default |
| 18 | Step and calorie estimates | Self (habit): distance × a constant | HIBERNATE | Left as is; they are part of saved stats |
| 19 | iOS build | Self: possible future phone. No iOS build found | HIBERNATE | Script stays; no iOS work or testing |
| 20 | Installable web app, offline cache | Self: no deployment found | HIBERNATE | Stays as is; no web-only work |
| 21 | Diagnostics log | Technical: the only way to see a failure on the phone | KEEP | Unchanged |
| 22 | End-to-end script | Technical: catches broken screens | KEEP | Fixed; MP4 export becomes opt-in |
| 23 | Open polish items in `REVIEW.md`, README roadmap | Self (perfectionism): feeds the next review round | **DELETE** | Keep the GPS review and the phone tests |
| 24 | Android APK build | Technical: the only route to the phone | KEEP | Never publishes an APK without the stable key |
| 25 | Old-data migrations | Technical: the phone may hold walks from an older version | KEEP | Unchanged |

**Gate:** 10 of 25 are DELETE (40%) and 3 are HIBERNATE, 52% together. This passes the 30–50% gate. About 970 of 8,170 lines in `src/` go as whole files (routes 329, Drive 246, progress and records 396), plus parts of other pages.

### 10% watchlist

| Cut | Restore it if |
|---|---|
| GPS accuracy slider (17) | Two outdoor walks sit on "Finding your location" for over a minute |
| Dark and Light maps (12) | You miss one while making two separate posts |

Anything else comes back only after you've wanted it on two real walks. Git history has the code.

### Safeguards that must not be cut

These fail quietly, long after the change: the draft and its single-transaction save, backup validation, old-data migrations, and the database tables for routes and goals. The features go, but their stored data stays in the database and in backups.

## Phase 2: speed and lock

- **Bottleneck:** getting a new build onto the phone without losing walks. Until the signing key is set, every update costs an uninstall, so nothing gets tested on a real walk.
- **In parallel:** the backup and signing key (Neo, on the phone and GitHub) don't block the code cuts (Claude).
- **Shorter loop:** merge → APK installs over the old one → walk → post. The default end-to-end run skips the MP4, which took about 56 minutes in the sandbox.
- **Automate last:** no new automation. Post by hand from the share sheet. Consider automating a step only after 5 real posts without a failure.

### Zero-tinkering lock

After the subtraction PR is merged and installed, change no feature, filter setting or style until **5 real walks have been recorded with the screen off and posted**, or 14 days have passed, whichever is later.

- **Allowed during the lock:** fixes for a lost walk, a failed save or a failed export.
- **Pass:** 5 of 5 walks saved, 5 of 5 posted without a retry, and no visible GPS spike on the map.
- **Fail:** export the walk's `.walk.json` and Copy diagnostics, then fix only what failed.

## Open question

**Esri imagery terms.** Posting a Satellite flyover publishes Esri imagery. The video carries the credit, but nobody has checked whether Esri's terms allow it. Outdoor avoids the question.
