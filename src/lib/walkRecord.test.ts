import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseWalkRecord, toWalkRecord, walkRecordJson, walksToCsv, looksLikeWalkRecord, WALK_RECORD_VERSION } from './walkRecord';
import { trackToGpx } from './gpx';
import { parseBackup } from '../db/backup';
import type { Activity, Track, TrackPoint } from '../types';

// No terrain tiles in tests.
vi.mock('./elevation', () => ({ sampleElevations: async () => null, TERRARIUM_URL: '' }));
const { DEFAULT_SETTINGS, db } = await import('../db/db');
const { importWalkRecord, recomputeAllActivities } = await import('./activityBuilder');

const T0 = Date.UTC(2026, 0, 1, 8);
const pts = (n: number, t0 = T0): TrackPoint[] => Array.from({ length: n }, (_, i) => ({ lat: 46 + (i * 7) / 111195, lon: 8, t: t0 + i * 5000, acc: 4 }));

function activity(id: string, over: Partial<Activity> = {}): Activity {
  return {
    id, name: `Walk ${id}`, type: 'walk', startedAt: T0, endedAt: T0 + 600_000, source: 'gps',
    stats: {
      distanceM: 833, elapsedS: 595, movingS: 595, avgPaceSPerKm: 714, avgSpeedMps: 1.4, elevGainM: 0, elevLossM: 0,
      minEleM: null, maxEleM: null, estSteps: 1111, estKcal: 40, bestEfforts: {}, splits: [], elevationSource: 'none',
    },
    bbox: [8, 46, 8.01, 46.01], preview: [[8, 46], [8, 46.007]], createdAt: T0, updatedAt: T0, notes: 'Hill, "steep", then coffee', ...over,
  };
}
const track = (id: string, pauses: [number, number][] = []): Track => ({ activityId: id, points: pts(120), pauses });

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); });

describe('walk record', () => {
  it('round-trips losslessly and carries a readable summary', () => {
    const a = activity('a'), t = track('a', [[T0 + 100_000, T0 + 160_000]]);
    const json = walkRecordJson(a, t);
    expect(looksLikeWalkRecord(json)).toBe(true);
    const rec = toWalkRecord(a, t);
    expect(rec.version).toBe(WALK_RECORD_VERSION);
    expect(rec.summary.start).toBe('2026-01-01T08:00:00.000Z');
    expect(rec.summary.points).toBe(120);
    const back = parseWalkRecord(json);
    expect(back.activity).toEqual(a);
    expect(back.track).toEqual(t);
  });

  it('rejects damaged, foreign and newer files with a clear message', () => {
    expect(() => parseWalkRecord('nope')).toThrow(/not JSON/);
    expect(() => parseWalkRecord('{"app":"stride"}')).toThrow(/Not a Stride walk record/);
    const good = toWalkRecord(activity('a'), track('a'));
    expect(() => parseWalkRecord(JSON.stringify({ ...good, version: 99 }))).toThrow(/newer version/);
    expect(() => parseWalkRecord(JSON.stringify({ ...good, track: track('other') }))).toThrow(/damaged/);
    expect(() => parseWalkRecord(JSON.stringify({ ...good, track: { ...good.track, points: [{ lat: 'x' }] } }))).toThrow(/damaged/);
  });

  it('imports once; importing again finds the existing walk', async () => {
    const json = walkRecordJson(activity('a'), track('a'));
    const first = await importWalkRecord(json, DEFAULT_SETTINGS);
    expect(first.duplicate).toBe(false);
    expect(first.activity.stats.distanceM).toBeGreaterThan(800); // recomputed from the track
    expect(first.activity.stats.gps).toBeDefined();
    const again = await importWalkRecord(json, DEFAULT_SETTINGS);
    expect(again.duplicate).toBe(true);
    expect(await db.activities.count()).toBe(1);
  });
});

describe('legacy mixed journeys (walking-only migration)', () => {
  const legacy = () => ({ ...activity('m', { name: 'Morning journey' }), type: 'mixed', stats: { ...activity('m').stats, journey: { distanceM: 5000, movingS: 900, modes: {} } } });

  it('backups with mixed journeys import them as walks without the journey breakdown', () => {
    const r = parseBackup(JSON.stringify({ app: 'stride', version: 1, activities: [legacy()], tracks: [track('m')] }), DEFAULT_SETTINGS);
    expect(r.activities[0].type).toBe('walk');
    expect('journey' in r.activities[0].stats).toBe(false);
  });

  it('stored mixed journeys become walks when stats are recomputed (STATS_VERSION 3)', async () => {
    await db.activities.put(legacy() as unknown as Activity);
    await db.tracks.put(track('m'));
    await recomputeAllActivities(DEFAULT_SETTINGS);
    const a = (await db.activities.get('m'))!;
    expect(a.type).toBe('walk');
    expect(a.name).toBe('Morning walk');
    expect('journey' in a.stats).toBe(false);
  });
});

describe('CSV walk log', () => {
  it('writes one escaped row per walk, oldest first', () => {
    const csv = walksToCsv([activity('b', { startedAt: T0 + 86_400_000, name: '=HYPERLINK("x")' }), activity('a')]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toMatch(/^date,start_time,end_time,name,type,distance_km/);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(',Walk a,walk,0.833,595,595,11.90,');
    expect(lines[1]).toContain('"Hill, ""steep"", then coffee"');
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`); // formula neutralised
  });
});

describe('GPX export', () => {
  it('splits the track at pauses and includes notes and start time', () => {
    const p = pts(10);
    const gpx = trackToGpx('A & B', p, { pauses: [[p[4].t + 1, p[5].t - 1]], notes: 'n<1>' });
    expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
    expect(gpx.match(/<trkpt /g)).toHaveLength(10);
    expect(gpx).toContain('<name>A &amp; B</name>');
    expect(gpx).toContain('<desc>n&lt;1&gt;</desc>');
    expect(gpx).toContain('<time>2026-01-01T08:00:00.000Z</time></metadata>');
    expect(trackToGpx('x', p).match(/<trkseg>/g)).toHaveLength(1);
  });
});
