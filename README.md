# Stride

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT) ![Platform: Web PWA · Android · iOS](https://img.shields.io/badge/platform-Web%20PWA%20%C2%B7%20Android%20%C2%B7%20iOS-3ddc84) ![TypeScript + React](https://img.shields.io/badge/TypeScript-React%2019-3178c6) [![Android APK](https://github.com/n30dyn4m1c/n30-walks/actions/workflows/android-apk.yml/badge.svg)](https://github.com/n30dyn4m1c/n30-walks/actions/workflows/android-apk.yml)

**React PWA and Capacitor app for recording walks: filtered GPS, 3D terrain flyovers, GPX and Google Drive export.**

Stride is a personal, walking-only tracker. It has no feeds, followers, leaderboards or account: walks stay on the device in IndexedDB and leave it only when you export them. One TypeScript codebase runs as a web app and, through Capacitor, as Android and iOS apps that keep tracking with the screen off.

## Features

- **Walk recording** with a glitch-resistant GPS pipeline: accuracy gating, a Kalman filter, glitch confirmation, gap re-seeding and stationary suppression. Pause, resume, hold-to-finish, and a crash-safe draft that survives reloads and app kills.
- **Walking only.** GPS jumps and rides (a bus with the recording left on) add no distance, pace, steps or records. Out-and-back GPS excursions are removed when a walk is saved.
- **Walk page** with a pace-coloured route on 3D terrain, five map styles, a terrain elevation profile linked to the map, splits, record badges and a GPS quality line.
- **Walk records:** lossless `.walk.json` (re-importable), GPX with pauses as track segments, a CSV log of all walks, and a full JSON backup.
- **Google Drive:** "Save to Google Drive" per walk and "Back up to Google Drive" on the web build (opt-in, `drive.file` scope). On Android and iOS the share sheet saves to Drive or Files.
- **3D flyover and WhatsApp Status:** chase-cam flyover of the route, exported as a 1080×1920 H.264 MP4 under 16 MB or a JPEG, with three overlay templates.
- **Routes:** plan routes snapped to footpaths, generate round-trip loops, and follow a route with "to go" and off-route warnings.
- **Progress:** personal records (1 km, mile, 5 km, 10 km, half-marathon distance), goals for any metric and period, streaks and trends.
- **Desk testing:** a GPS simulator (5×/10×/30×) with noise and glitches, and demo walks.

## How it works

```text
raw GPS fix ─▶ gpsFilter.ts ─────────────────────────▶ track points ─▶ stats.ts ─────────────────────────▶ saved walk
               accuracy gate, warm-up on a good fix                    WalkSegments: pauses, jumps, rides
               prediction gate + 3-fix confirmation                    removeExcursions (on save)
               gap re-seed, Kalman, stationary suppression             distance, pace, splits, PRs, GPS quality
```

- **Recording.** `tracking/recorder.ts` is a small state machine fed by a location provider: W3C Geolocation on the web, the Capacitor background-geolocation plugin on Android and iOS, or a simulator. The in-progress walk is written to IndexedDB every few seconds.
- **Counting distance.** The live screen and the saved stats use the same `WalkSegments` rule. A segment is a jump when it needs more than 4 m/s after allowing for position error; segments are also skipped while net movement over the last 20 s is faster than walking. Diagnosis, test data and residual risks: [`docs/REVIEW.md`](docs/REVIEW.md#gps-jump-review).
- **Saving.** Elevation is sampled from AWS Terrarium terrain tiles so profiles match the 3D map; stats, records and goals are derived from the stored track.
- **Video.** Each flyover frame is rendered by MapLibre, composited with the overlay, encoded with WebCodecs (H.264) and muxed into MP4 with Mediabunny.

| Stack | |
|---|---|
| UI | React 19, TypeScript, Vite PWA |
| Mobile | Capacitor 8, `@capacitor-community/background-geolocation` |
| Maps | MapLibre GL JS 5; OpenFreeMap, CARTO, Esri tiles; AWS Terrarium DEM |
| Storage | IndexedDB via Dexie |
| Routing | OSRM `foot` profile (FOSSGIS), straight-line fallback |
| Export | WebCodecs + Mediabunny (MP4), GPX 1.1, CSV, Google Drive API |

Stack rationale, data model and the walk record format: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Export files

| File | Use it for |
|---|---|
| `YYYY-MM-DD-name.walk.json` | Lossless archive of one walk; import it back from History → Import |
| `YYYY-MM-DD-name.gpx` | Other maps and fitness apps; pauses are separate track segments |
| `stride-walks.csv` | One row per walk, metric units, for spreadsheets |
| `stride-backup-YYYY-MM-DD.json` | Everything, for moving to a new device (Settings → Import backup) |

## Files

```text
src/
  main.tsx, App.tsx        entry point and routes
  types.ts                 domain types
  pages/                   Home (Today), Record, History, Activity, Studio, Routes, Progress, Settings
  components/              MapView, Charts, DraftCard, Icon, ui (shared primitives)
  tracking/providers.ts    Web, Native and Simulated location providers
  tracking/recorder.ts     recording state machine and React hook
  lib/gpsFilter.ts         accuracy and glitch rejection, Kalman filter, stationary suppression
  lib/stats.ts             WalkSegments, removeExcursions, splits, best efforts, calories
  lib/activityBuilder.ts   track → cleaned, terrain-corrected stats → saved walk; imports; demo data
  lib/walkRecord.ts        .walk.json records and the CSV walk log
  lib/googleDrive.ts       Google sign-in and Drive uploads
  lib/gpx.ts               GPX import and export
  lib/records.ts           records, goals, streaks
  lib/elevation.ts         terrain elevation sampling
  lib/routing.ts           route planning and loop generator
  lib/diagnostics.ts       on-device error log for Settings → Copy diagnostics
  lib/                     also demo, format, geo, haptics, mapLayers, mapStyles, wakeLock
  flyover/plan.ts          flyover camera timeline
  flyover/scene.ts         flyover map layers and per-frame camera
  media/videoExport.ts     WebCodecs + Mediabunny MP4 pipeline
  media/walkExport.ts      walk files, CSV log and Drive uploads
  media/                   also imageExport, offscreenMap, overlay, share
  db/db.ts                 Dexie schema, settings, backup export and import
  db/backup.ts             validation of imported JSON
  styles/global.css        design system
public/                    PWA manifest, icon, service worker
scripts/e2e.mjs            Playwright end-to-end check
scripts/mobile.mjs         one-command Capacitor setup for Android and iOS
.github/workflows/         Android APK build and release
docs/REVIEW.md             review tracker, GPS jump review, device test plan
docs/ARCHITECTURE.md       stack rationale, data model, walk record format
.env.example               optional build settings
```

Unit tests (`*.test.ts`) sit next to the code they cover.

## Setup

You need Node 20+ and npm. Mobile builds also need Android Studio (SDK 35+) or Xcode 16+.

```bash
npm install
npm run dev              # http://localhost:5173, also on your LAN
npm test                 # unit tests
npm run lint             # ESLint
npm run build            # type-check and production build into dist/
npm run preview          # serve the production build
npm run e2e              # after build: headless end-to-end run
npm run mobile:android   # build, create android/, patch permissions, open Android Studio
npm run mobile:ios       # same for iOS (macOS only); set your signing team in Xcode
```

**Phone over the web:** browsers allow GPS only on `https://` or `localhost`, so deploy `dist/` to a static HTTPS host or tunnel the dev server. Web GPS stops when the screen locks; pocket tracking needs the native app.

### Android APK from CI

Every push to `main` publishes `Stride.apk` on the `apk-latest` release. For a new APK to install over the old one (keeping your walks), every build must be signed with the same key. Add these repository secrets under Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | The keystore file, base64-encoded (`base64 -w0 stride.keystore`) |
| `ANDROID_KEYSTORE_PASSWORD` | Its password |
| `ANDROID_KEY_ALIAS` (optional) | Key alias; default `stride` |
| `ANDROID_KEY_PASSWORD` (optional) | Key password; default: the keystore password |

To make a key:

```bash
keytool -genkeypair -keystore stride.keystore -storetype PKCS12 -alias stride -keyalg RSA -keysize 4096 -validity 36500 -dname CN=Stride
```

Keep a copy of the keystore: if it is lost, the next update needs an uninstall. Without these secrets, each build gets a throwaway key and Android refuses the update.

### Google Drive (optional, web build)

1. In Google Cloud Console, create a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen (External; testing mode with your account as a test user is enough) with the scope `.../auth/drive.file`.
3. Create an **OAuth client ID** of type *Web application* and add every origin you serve Stride from under *Authorised JavaScript origins*.
4. Copy `.env.example` to `.env.local`, set `VITE_GOOGLE_CLIENT_ID`, and rebuild.

The client ID is public; there is no client secret. Without it the Drive buttons are hidden. The native apps save to Drive through the share sheet, because Google blocks sign-in inside WebViews.

## Config

| Setting | Where | Default | Effect |
|---|---|---|---|
| `VITE_GOOGLE_CLIENT_ID` | `.env.local` | empty | Shows the Google Drive buttons on the web build |
| `VITE_ROUTING_URL` | `.env.local` | FOSSGIS OSRM foot | Self-hosted OSRM-compatible router |
| GPS accuracy threshold | Settings → Recording | ±35 m | Fixes reported worse than this are ignored |
| Keep screen on | Settings → Recording | on (web), off (native) | Wake lock while recording |
| Units, weight, stride | Settings | km, 70 kg, 0.75 m | Splits, calories and steps; changing them recomputes every walk |
| `MAX_WALK_SPEED_MPS` | `src/lib/stats.ts` | 4 m/s | Faster than this is a jump or a ride, not walking |
| `SUSTAINED_WINDOW_S` | `src/lib/stats.ts` | 20 s | Window for the sustained-speed rule |
| `DEFAULT_FILTER` | `src/lib/gpsFilter.ts` | see file | Accuracy gates, Kalman noise, glitch confirmation, gap length |

## Notes

- **Steps and calories are estimates** (distance ÷ stride, walking MET × weight). There is no pedometer or health-platform integration.
- **Walking only.** A run or ride with the recording on shows on the map but adds nothing to the stats. Up to ~15 s at the start of a ride can still count, and ~20 s of walking right after a one-way GPS jump may not.
- **Online services** see the map area, never your walks: OpenFreeMap, CARTO and Esri tiles, AWS terrain, and the OSRM router (which receives your waypoints). Google Drive receives only files you save there.
- **Tile licensing:** check Esri World Imagery and CARTO terms before any public or commercial use.
- **Verification status and the real-device test plan** are in [`docs/REVIEW.md`](docs/REVIEW.md).
- **Roadmap:** offline map packs, a native H.264 fallback encoder, Health Connect / HealthKit steps, audio cues per km.

## License

This project is licensed under the [MIT License](LICENSE).

## Author

**Neo Malesa** — [n30dyn4m1c](https://github.com/n30dyn4m1c)
