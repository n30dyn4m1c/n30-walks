/**
 * Saving walk records out of the app: to a file / the share sheet (all
 * platforms; on Android and iOS the sheet offers "Save to Drive" and Files),
 * or straight to Google Drive (web build with a client ID, see googleDrive.ts).
 */
import type { Activity, Track } from '../types';
import { trackToGpx } from '../lib/gpx';
import { walkFileStem, walkRecordJson, walksToCsv } from '../lib/walkRecord';
import { drive, type DriveFile } from '../lib/googleDrive';
import { db, exportBackup } from '../db/db';
import { saveBlob, slug, type ShareOutcome } from './share';

export type WalkFileKind = 'gpx' | 'json';

const GPX_MIME = 'application/gpx+xml';
const JSON_MIME = 'application/json';
const CSV_MIME = 'text/csv';

export function walkFile(activity: Activity, track: Track, kind: WalkFileKind): { name: string; blob: Blob; mime: string } {
  const stem = walkFileStem(activity, slug);
  return kind === 'gpx'
    ? { name: `${stem}.gpx`, mime: GPX_MIME, blob: new Blob([trackToGpx(activity.name, track.points, { pauses: track.pauses, notes: activity.notes })], { type: GPX_MIME }) }
    : { name: `${stem}.walk.json`, mime: JSON_MIME, blob: new Blob([walkRecordJson(activity, track)], { type: JSON_MIME }) };
}

/** Save one walk as a file (download on the web, share sheet on native). */
export function saveWalkFile(activity: Activity, track: Track, kind: WalkFileKind): Promise<ShareOutcome> {
  const f = walkFile(activity, track, kind);
  return saveBlob(f.blob, f.name);
}

/** Upload a walk's GPX and walk record to the "Stride walks" folder in Google Drive. */
export async function saveWalkToDrive(activity: Activity, track: Track): Promise<DriveFile[]> {
  const d = drive();
  const out: DriveFile[] = [];
  for (const kind of ['gpx', 'json'] as const) {
    const f = walkFile(activity, track, kind);
    out.push(await d.upload(f.name, f.blob, f.mime));
  }
  return out;
}

export const backupFileName = (ms = Date.now()) => `stride-backup-${new Date(ms).toISOString().slice(0, 10)}.json`;
export const WALK_LOG_NAME = 'stride-walks.csv';

export async function walkLogCsv(): Promise<string> {
  return walksToCsv(await db.activities.toArray());
}

/** Upload today's full backup and the CSV walk log to Google Drive. */
export async function backupToDrive(): Promise<DriveFile[]> {
  const d = drive();
  const backup = await d.upload(backupFileName(), new Blob([await exportBackup()], { type: JSON_MIME }), JSON_MIME);
  const log = await d.upload(WALK_LOG_NAME, new Blob([await walkLogCsv()], { type: CSV_MIME }), CSV_MIME);
  return [backup, log];
}
