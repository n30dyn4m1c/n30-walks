/**
 * Walk records: portable, self-describing files for one walk, and a CSV log of
 * all walks. These are what the user saves to Files / Google Drive.
 *
 *  - `*.walk.json` ("stride-walk" v1): the stored activity and its full track,
 *    plus a human-readable summary. Lossless: re-importing it restores the walk
 *    exactly (stats are recomputed with the importer's settings).
 *  - `*.gpx` (see gpx.ts): for other apps and maps. Pauses become separate
 *    track segments.
 *  - `stride-walks.csv`: one row per walk, metric units, for spreadsheets.
 */
import type { Activity, Track } from '../types';
import { normalizeActivity, validActivity, validTrack } from '../db/backup';
import { STATS_VERSION } from './stats';

export const WALK_RECORD_FORMAT = 'stride-walk';
export const WALK_RECORD_VERSION = 1;

export interface WalkRecordSummary {
  name: string;
  /** ISO 8601, UTC */
  start: string;
  end: string;
  /** Minutes east of UTC on the recording device when the walk started (e.g. 120 for UTC+2). */
  utcOffsetMin: number;
  distanceM: number;
  movingS: number;
  elapsedS: number;
  avgPaceSPerKm: number;
  elevGainM: number;
  elevLossM: number;
  estSteps: number;
  estKcal: number;
  points: number;
}

export interface WalkRecord {
  format: typeof WALK_RECORD_FORMAT;
  version: number;
  exportedAt: string;
  /** STATS_VERSION the stats in `activity` were computed with. */
  statsVersion: number;
  summary: WalkRecordSummary;
  activity: Activity;
  track: Track;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function toWalkRecord(activity: Activity, track: Track, now = Date.now()): WalkRecord {
  const s = activity.stats;
  return {
    format: WALK_RECORD_FORMAT,
    version: WALK_RECORD_VERSION,
    exportedAt: new Date(now).toISOString(),
    statsVersion: STATS_VERSION,
    summary: {
      name: activity.name,
      start: new Date(activity.startedAt).toISOString(),
      end: new Date(activity.endedAt).toISOString(),
      utcOffsetMin: -new Date(activity.startedAt).getTimezoneOffset(),
      distanceM: r1(s.distanceM),
      movingS: Math.round(s.movingS),
      elapsedS: Math.round(s.elapsedS),
      avgPaceSPerKm: Math.round(s.avgPaceSPerKm),
      elevGainM: r1(s.elevGainM),
      elevLossM: r1(s.elevLossM),
      estSteps: s.estSteps,
      estKcal: s.estKcal,
      points: track.points.length,
    },
    activity,
    track,
  };
}

export function walkRecordJson(activity: Activity, track: Track): string {
  return JSON.stringify(toWalkRecord(activity, track), null, 1);
}

/** Is this JSON text a walk record (as opposed to a full backup or something else)? */
export function looksLikeWalkRecord(json: string): boolean {
  return /"format"\s*:\s*"stride-walk"/.test(json.slice(0, 400));
}

/** Parse and validate a walk record. Throws a user-facing message if it can't be used. */
export function parseWalkRecord(json: string): { activity: Activity; track: Track; statsVersion: number } {
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new Error('This file isn’t a valid walk record (not JSON).'); }
  const d = data as Partial<WalkRecord> | null;
  if (!d || typeof d !== 'object' || d.format !== WALK_RECORD_FORMAT) throw new Error('Not a Stride walk record');
  if (!Number.isInteger(d.version) || (d.version as number) < 1) throw new Error('This walk record is damaged (unknown version).');
  if ((d.version as number) > WALK_RECORD_VERSION) throw new Error('This walk record was made by a newer version of Stride. Update the app, then import it again.');
  if (!validActivity(d.activity) || !validTrack(d.track) || d.track.activityId !== d.activity.id) throw new Error('This walk record is damaged.');
  return { activity: normalizeActivity(d.activity), track: d.track, statsVersion: typeof d.statsVersion === 'number' ? d.statsVersion : 1 };
}

// ---------------- CSV walk log ----------------

const CSV_HEADER = [
  'date', 'start_time', 'end_time', 'name', 'type', 'distance_km', 'moving_time_s', 'elapsed_time_s',
  'avg_pace_min_per_km', 'elev_gain_m', 'elev_loss_m', 'steps_est', 'kcal_est', 'source', 'notes', 'id',
];

function csvCell(v: string | number): string {
  const s = String(v);
  // Quote anything with separators/quotes/newlines; neutralise spreadsheet formulas.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === 'string' ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const localTime = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

/** One row per walk, oldest first, metric units, local date/time of the device exporting. */
export function walksToCsv(activities: Activity[]): string {
  const rows = [...activities].sort((a, b) => a.startedAt - b.startedAt).map((a) => {
    const s = a.stats;
    return [
      localDate(a.startedAt), localTime(a.startedAt), localTime(a.endedAt), a.name, a.type,
      (s.distanceM / 1000).toFixed(3), Math.round(s.movingS), Math.round(s.elapsedS),
      s.avgPaceSPerKm > 0 ? (s.avgPaceSPerKm / 60).toFixed(2) : '', Math.round(s.elevGainM), Math.round(s.elevLossM),
      s.estSteps, s.estKcal, a.source, a.notes ?? '', a.id,
    ].map(csvCell).join(',');
  });
  return [CSV_HEADER.join(','), ...rows].join('\r\n') + '\r\n';
}

/** File name stem for one walk: `2026-12-01-morning-walk`. */
export function walkFileStem(activity: Activity, slug: (s: string) => string): string {
  return `${localDate(activity.startedAt)}-${slug(activity.name)}`;
}
