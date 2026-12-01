# Stride architecture

Design notes behind the [README](../README.md): why the stack looks the way it does, and how data is stored.

## Why this stack

| Decision | Choice | Why |
|---|---|---|
| App framework | React + Vite + TypeScript web app, wrapped with Capacitor for Android and iOS | One codebase covers web and mobile. MapLibre GL JS runs in the browser and in a WebView, and the WebView also provides WebCodecs (hardware H.264 encoding) and canvas compositing, which the video export depends on. Flutter and React Native have no mature, free 3D-terrain map that can be captured frame by frame into an MP4. |
| Maps / 3D | MapLibre GL JS 5 with `raster-dem` terrain, sky/fog, hillshade and `color-relief` | Open source, no API key, true 3D terrain with pitch up to 85°. Route, marker and halo are drawn in WebGL, so exported frames contain exactly what the player shows. |
| Tiles | OpenFreeMap (Outdoor, Light), CARTO (Dark), Esri (Satellite), self-built Relief style from AWS Terrarium DEM | None need a key. Relief needs only DEM tiles, so it is also the automatic fallback when a basemap provider can't be reached. |
| Background GPS | `@capacitor-community/background-geolocation` | Android foreground service and iOS background location mode, so tracking continues with the screen off. Browsers can't do this, and the app says so on screen. |
| Video | Frame-by-frame render → WebCodecs `VideoEncoder` (H.264) → Mediabunny MP4 muxer | Deterministic 30 fps 1080×1920 MP4 with fast-start on any device speed; a slow phone just takes longer. MediaRecorder drops frames and produces WebM on Chrome, which WhatsApp doesn't accept. |
| Storage | IndexedDB via Dexie | Local-first, works offline, identical in the browser and the native WebView. Tracks are stored apart from summaries so list and analytics screens stay fast. |
| Routing | OSRM `foot` profile (FOSSGIS public instance), straight-line fallback | No key needed. Set `VITE_ROUTING_URL` to self-host. |
| Cloud copy | Google Drive REST API with Google Identity Services, `drive.file` scope | User-initiated, no server and no client secret; Stride sees only files it created. |

## Data model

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

## Walk record format

`*.walk.json` files use format `stride-walk`, version 1 (`src/lib/walkRecord.ts`):

| Field | Contents |
|---|---|
| `format`, `version` | `"stride-walk"`, `1` |
| `exportedAt` | ISO 8601 UTC |
| `statsVersion` | `STATS_VERSION` the stats were computed with |
| `summary` | Name, ISO start and end, `utcOffsetMin`, distance, moving and elapsed time, pace, climb, steps, kcal, point count (for people; ignored on import) |
| `activity`, `track` | The stored walk and its full track, exactly as in IndexedDB |

Importing validates every field, turns legacy mixed journeys into walks, finds an existing copy by id or by start time and distance, and recomputes stats with the importing device's settings.
