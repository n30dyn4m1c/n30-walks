# Stride

[![Android APK](https://github.com/n30dyn4m1c/n30-walks/actions/workflows/android-apk.yml/badge.svg)](https://github.com/n30dyn4m1c/n30-walks/actions/workflows/android-apk.yml)
![Platform: Web PWA · Android · iOS](https://img.shields.io/badge/platform-Web%20PWA%20%C2%B7%20Android%20%C2%B7%20iOS-3ddc84)
![TypeScript + React](https://img.shields.io/badge/TypeScript-React%2019-3178c6)

**React PWA and Capacitor app for recording walks: filtered GPS, 3D terrain flyovers, GPX and Google Drive export.**

Stride is a personal, walking-only tracker. It records walks with a glitch-resistant GPS pipeline, shows them on a 3D terrain map, plays a flyover video of the route, and exports 9:16 images and MP4s for WhatsApp Status. There are no feeds, followers, clubs or leaderboards, and no account: walks live on the device in IndexedDB and leave it only when you export them.

```bash
npm install && npm run dev        # web (desktop, or a phone on the same Wi-Fi)
```

---

## Features

- **Walk recording.** GPS with accuracy gating, a constant-velocity Kalman filter, glitch confirmation, gap re-seeding and stationary suppression. Pause and resume, auto-pause indicator, hold-to-finish, crash-safe draft that survives reloads and app kills.
- **Walking only.** Anything faster than walking (GPS jumps, or a bus ride with the recording left on) adds no distance, pace, steps or records. Out-and-back GPS excursions are removed when the walk is saved.
- **Walk page.** Pace-coloured route on 3D terrain, five map styles, DEM elevation profile linked to the map, splits, personal-record badges, and a GPS quality line (typical accuracy, signal gaps, jumps not counted).
- **Walk records.** Save any walk as a lossless `.walk.json` record (re-importable) or as GPX (pauses become track segments). Export a CSV log of all walks and a full JSON backup.
- **Google Drive.** On the web build, "Save to Google Drive" and "Back up to Google Drive" upload to a `Stride walks` folder (opt-in, `drive.file` scope). On Android and iOS the share sheet saves to Drive or Files.
- **3D flyover and WhatsApp Status.** Intro swoop, chase cam and outro orbit; 1080×1920 (or 720p) H.264 MP4 under 16 MB and a JPEG still; three overlay templates with custom colours and stats.
- **Routes.** Plan routes snapped to footpaths, generate round-trip loops of a target length, follow a route while recording with "to go" and off-route warnings.
- **Progress.** Personal records (1 km, mile, 5 km, 10 km, half marathon distance), goals for any metric and period, streaks, weekly and monthly trends.
- **Desk testing.** A GPS simulator (5×/10×/30×) feeds noisy fixes with glitches through the real pipeline, and demo walks fill every screen.

---

## How it works

```text
┌──────────────────────── React 19 + TypeScript (one codebase) ─────────────────────────┐
│ pages/      Today · Record · History · Activity · Studio · Routes · Progress · Settings│
│ components/ MapView (MapLibre) · Charts (SVG) · UI primitives                          │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ tracking/   recorder (state machine + crash-safe draft) ← LocationProvider             │
│             ├─ WebProvider        W3C Geolocation (browser / PWA)                      │
│             ├─ NativeProvider     Capacitor background-geolocation (foreground service)│
│             └─ SimulatedProvider  accelerated noisy replay for desk testing            │
│ lib/        gpsFilter · stats · records · elevation (DEM) · walkRecord · googleDrive   │
│             routing (OSRM foot) · gpx · geo · mapStyles · mapLayers · format · demo    │
│ flyover/    plan.ts (pure camera math, tested) · scene.ts (binds the plan to MapLibre) │
│ media/      overlay · videoExport (WebCodecs → H.264 MP4) · imageExport · share        │
│             walkExport (walk files, Drive uploads)                                     │
│ db/         Dexie / IndexedDB: activities · tracks · routes · goals · settings · draft │
└────────────────────────────────────────────────────────────────────────────────────────┘
        Web: Vite PWA                       Mobile: Capacitor 8 shell (Android / iOS)
```

### GPS pipeline

```text
raw fix ─▶ gpsFilter.ts ─────────────────────────────────────▶ track points ─▶ stats.ts ──────────────────────▶ saved walk
           accuracy gate · warm-up on a good fix                               WalkSegments: pauses, jumps, rides
           prediction gate + 3-fix glitch confirmation                         removeExcursions (on save)
           gap re-seed · Kalman smoothing · stationary suppression             distance, pace, splits, PRs, GPS quality
```

The recorder and the saved stats use the same `WalkSegments` rule, so the numbers on screen while walking are the numbers that get saved. A segment counts as a **jump** when it needs more than 4 m/s after allowing for both points' position error; the sustained rule skips segments while the net movement over the last 20 s is faster than walking. The full diagnosis, tuning data and residual risks are in [`docs/REVIEW.md`](docs/REVIEW.md#gps-jump-review).

### Walk records

| File | Contents | Use it for |
|---|---|---|
| `YYYY-MM-DD-name.walk.json` | Format `stride-walk` v1: the stored walk and its full track (points, pauses), plus a readable summary (ISO times, UTC offset, distance, times, pace, climb, steps, kcal) | Lossless archive. Import it back from **History → Import**; stats are recomputed with that device's settings, and importing twice finds the existing walk |
| `YYYY-MM-DD-name.gpx` | GPX 1.1 track, one `<trkseg>` per stretch between pauses, notes in `<desc>` | Other maps and fitness apps; History → Import restores the pauses |
| `stride-walks.csv` | One row per walk, metric units, local date and time | Spreadsheets (Google Sheets, Excel) |
| `stride-backup-YYYY-MM-DD.json` | Everything: walks, tracks, routes, goals, settings | Moving to a new device (Settings → Import backup) |

### Why this stack

| Decision | Choice | Why |
|---|---|---|
| App framework | React + Vite + TypeScript, wrapped with Capacitor | One codebase for web and mobile. MapLibre's 3D terrain and WebCodecs H.264 encoding both run in the browser and the native WebView. |
| Maps / 3D | MapLibre GL JS 5 with `raster-dem` terrain, hillshade and `color-relief` | Open source, no API key, true 3D terrain, and the route is drawn in WebGL so exported frames match the player. |
| Tiles | OpenFreeMap, CARTO, Esri, and a self-built Relief style from AWS Terrarium DEM | No keys. Relief needs only DEM tiles and is the automatic fallback. |
| Background GPS | `@capacitor-community/background-geolocation` | Android foreground service and iOS background location, so tracking works with the screen off. |
| Video | Frame-by-frame render → WebCodecs `VideoEncoder` → Mediabunny MP4 muxer | Deterministic 30 fps 1080×1920 MP4 on any device speed; WhatsApp accepts it. |
| Storage | IndexedDB via Dexie | Local-first and offline; tracks are stored apart from summaries so lists stay fast. |
| Routing | OSRM `foot` profile (FOSSGIS public instance), straight-line fallback | No key; set `VITE_ROUTING_URL` to self-host. |
| Cloud copy | Google Drive REST API with Google Identity Services, `drive.file` scope | User-initiated, no server and no client secret; Stride sees only files it created. |

### Data model

Types are in `src/types.ts`, storage in `src/db/db.ts`.

| Table | Key | Contents |
|---|---|---|
| `activities` | `id`, indexed `startedAt` | Name, type (`walk`, or `hike` above 150 m of climbing), times, `source` (`gps`, `simulated`, `gpx`, `demo`), `stats` (distance, elapsed and moving time, pace, speed, elevation, steps, kcal, `bestEfforts`, `splits`, `elevationSource`, `gps` quality summary), `bbox`, an 80-point `preview`, optional `routeId` and `notes` |
| `tracks` | `activityId` | Filtered `TrackPoint[]` (`lat`, `lon`, `t`, `ele`, `acc`) and manual `pauses[]` |
| `routes` | `id`, indexed `updatedAt` | Waypoints, routed geometry, distance, climb, `source`, `snapped` |
| `goals` | `id` | `metric`, `period`, `target` |
| `settings` | `'settings'` | Units, weight, stride, default map, GPS accuracy threshold, wake lock, default overlay |
| `drafts` | `'draft'` | The in-progress recording, saved every 5 s and on every state change |

Personal records, goals, streaks and trends are derived from activity summaries, never stored, so deleting or editing a walk can't leave a stale record. Stored stats carry a `STATS_VERSION` (now 3) and are recomputed once on launch when the algorithm changes; walks recorded as "mixed journeys" by older versions become plain walks then.

---

## Files

```text
src/
  types.ts                 domain types
  db/db.ts                 Dexie schema, settings, save/delete, backup export and import
  db/backup.ts             backup and record validation (untrusted JSON)
  lib/gpsFilter.ts         accuracy + glitch rejection, Kalman filter, stationary suppression
  lib/stats.ts             WalkSegments (pauses, jumps, rides), removeExcursions, splits, best efforts, MET kcal
  lib/walkRecord.ts        stride-walk JSON records and the CSV walk log
  lib/googleDrive.ts       Google Identity Services sign-in and Drive uploads
  lib/gpx.ts               GPX 1.1 import and export
  lib/records.ts           PRs, goal progress, periods, streaks
  lib/elevation.ts         Terrarium DEM sampling
  lib/activityBuilder.ts   points → cleaned, DEM-corrected stats → saved walk; imports; demo seeding
  lib/routing.ts           OSRM foot routing, loop generator, fallback
  lib/diagnostics.ts       on-device error log (no locations) for Settings → Copy diagnostics
  lib/geo.ts, mapStyles.ts, mapLayers.ts, format.ts, demo.ts, haptics.ts, wakeLock.ts
  tracking/providers.ts    Web / Native / Simulated location providers
  tracking/recorder.ts     recording state machine + React hook
  flyover/plan.ts          camera timeline, bearing smoothing, live stats
  flyover/scene.ts         MapLibre layers and per-frame camera
  media/overlay.ts         canvas overlay shared by preview, MP4 and JPEG
  media/videoExport.ts     WebCodecs + Mediabunny pipeline
  media/walkExport.ts      walk files, CSV log and Google Drive uploads
  media/share.ts           native share sheet, Web Share, download
  components/, pages/      UI
scripts/e2e.mjs            Playwright end-to-end check (records, exports, ffprobe-validates)
scripts/mobile.mjs         one-command Capacitor setup with permission patching
eslint.config.js           ESLint (typescript-eslint, react-hooks), run in CI
docs/REVIEW.md             code review and fix tracker, GPS jump review, device test plan
.env.example               optional build settings (Google Drive client ID, routing URL)
```

Unit tests sit next to the code (`*.test.ts`): GPS filter budgets, the full GPS pipeline (no false jumps on brisk or noisy walks, multipath excursions, a forgotten bus ride), stats, records, backups, walk records, CSV, GPX export, the Drive client, the recorder and the flyover camera.

---

## Setup and run

You need Node 20+ and npm. Mobile builds also need Android Studio (SDK 35+) or Xcode 16+.

```bash
npm install
npm run dev          # http://localhost:5173, also on your LAN for phones
npm test             # unit tests (vitest)
npm run lint         # ESLint
npm run build        # type-check + production build into dist/
npm run preview      # serve the production build
npm run e2e          # after build: headless end-to-end run, artifacts in e2e-output/
npm run mobile:android   # build, create android/, patch permissions, open Android Studio
npm run mobile:ios       # same for iOS (macOS only); set your signing team in Xcode
```

**On a phone over the web:** browsers only allow GPS on `https://` or `localhost`. Deploy `dist/` to any static HTTPS host, or tunnel the dev server (for example Chrome's `chrome://inspect` port forwarding). Web GPS stops when the screen locks; pocket tracking needs the native build.

### Android APK from CI

Every push to `main` publishes `Stride.apk` on the `apk-latest` release. For a new APK to install over the old one (keeping your walks), every build must be signed with the same key. Add two repository secrets under Settings → Secrets and variables → Actions:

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

Keep a copy of it: if you lose it, the next update needs an uninstall. Without these secrets, CI signs each build with a new throwaway key and Android refuses the update.

### Google Drive (optional, web build)

1. In Google Cloud Console, create a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen (External, testing mode is fine for personal use; add your Google account as a test user). Add the scope `.../auth/drive.file`.
3. Create an **OAuth client ID** of type *Web application*. Under *Authorised JavaScript origins*, add every origin you serve Stride from (for example `http://localhost:5173` and your HTTPS host).
4. Copy `.env.example` to `.env.local` and set `VITE_GOOGLE_CLIENT_ID`. Rebuild.

The client ID is public and safe to ship in the bundle; there is no client secret. Without it the Drive buttons are hidden. The native apps don't use it: Google blocks sign-in inside WebViews, so they save to Drive through the share sheet.

---

## Config

| Setting | Where | Default | Effect |
|---|---|---|---|
| `VITE_GOOGLE_CLIENT_ID` | `.env.local` (build time) | empty | Shows "Save to Google Drive" and "Back up to Google Drive" on the web build |
| `VITE_ROUTING_URL` | `.env.local` (build time) | FOSSGIS OSRM foot | Self-hosted OSRM-compatible router for route planning |
| GPS accuracy threshold | Settings → Recording | ±35 m | Fixes reported worse than this are ignored |
| Keep screen on | Settings → Recording | on (web), off (native) | Wake lock while recording |
| Units, weight, stride | Settings | km, 70 kg, 0.75 m | Splits, calories, steps; changing them recomputes every walk |

| Tuning constant | File | Value | Meaning |
|---|---|---|---|
| `MAX_WALK_SPEED_MPS` | `lib/stats.ts` | 4 m/s | Faster than this is not walking (jump or ride) |
| `SUSTAINED_WINDOW_S` | `lib/stats.ts` | 20 s | Window for the sustained-speed rule |
| `MAX_GAP_S` | `lib/stats.ts` | 60 s | Longer silences are signal gaps |
| `DEFAULT_FILTER` | `lib/gpsFilter.ts` | see file | Accuracy gates, Kalman noise, glitch confirmation, gap length |

---

## Notes and caveats

- **Steps and calories are estimates** (distance ÷ stride, walking MET × weight). There is no pedometer or health-platform integration yet.
- **Elevation comes from the DEM** (AWS Terrarium tiles at zoom 14), so profiles match the 3D terrain. Offline, it falls back to GPS altitude and is filled in later.
- **Online services** see the area you look at, never your walks: OpenFreeMap, CARTO and Esri tiles, AWS terrain, and the OSRM router (which receives your waypoints). Google Drive receives only files you choose to save there.
- **Walking only:** running and rides are not tracked. If you run or ride with the recording on, that stretch shows on the map but adds nothing to the stats. Up to ~15 s at the start of a ride can still count, and ~20 s of walking right after a one-way GPS jump may not.
- **Tile licensing:** check Esri World Imagery and CARTO terms before any public or commercial use.
- **Verification status, open bugs and the real-device test plan** are tracked in [`docs/REVIEW.md`](docs/REVIEW.md).
- **Next:** offline map packs, a native H.264 fallback encoder, Health Connect / HealthKit steps, audio cues per km.

---

## License

No license has been chosen yet, so default copyright applies. The owner will add a `LICENSE` file.

## Author

**Neo Malesa** — [n30dyn4m1c](https://github.com/n30dyn4m1c)
