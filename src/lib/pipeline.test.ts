/**
 * End-to-end GPS pipeline: raw fixes → GpsFilter → removeExcursions → computeStats,
 * the same path a recorded walk takes. Guards against the walking-only rules
 * (jumps, rides) eating real walking, and checks the glitch cases they target.
 */
import { describe, expect, it } from 'vitest';
import { GpsFilter, type RawFix } from './gpsFilter';
import { computeStats, removeExcursions } from './stats';
import { rng, gaussian, proceduralLoop } from './demo';
import { cumulativeDistances, pointAtDistance } from './geo';
import type { TrackPoint } from '../types';

const opts = { weightKg: 70, strideM: 0.75 };
const K = 77_300; // m per degree of longitude at 46°N (approx.)

function pipeline(fixes: RawFix[]) {
  const f = new GpsFilter();
  const pts: TrackPoint[] = [];
  for (const x of fixes) { const r = f.push(x); if (r.kind === 'accepted') pts.push(r.point); }
  const clean = removeExcursions(pts);
  return { pts, clean, stats: computeStats(clean.points, opts) };
}

/** A winding loop walked at `speed` with Gaussian noise and ~1 % wild fixes. */
function noisyLoop(seed: number, noise: number, speed: number): RawFix[] {
  const path = proceduralLoop([8.03, 46.62], 3000, seed * 7);
  const cum = cumulativeDistances(path);
  const r = rng(seed);
  const fixes: RawFix[] = [];
  for (let t = 0, d = 0; d < cum[cum.length - 1]; t++, d += speed) {
    const { p } = pointAtDistance(path, cum, d);
    const glitch = r() < 0.01;
    const n = glitch ? 120 : noise;
    fixes.push({ lat: p[1] + (gaussian(r) * n) / 111_320, lon: p[0] + (gaussian(r) * n) / 76_500, t: t * 1000, acc: glitch ? 12 : noise + 2 });
  }
  return fixes;
}

describe('GPS pipeline (walking only)', () => {
  it('never mistakes ordinary or brisk walking for jumps or excursions', () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const noise of [3, 5, 8]) {
        for (const speed of [1.0, 1.4, 2.0, 2.6]) {
          const { clean, stats } = pipeline(noisyLoop(seed, noise, speed));
          expect(clean.excursions).toBe(0);
          // Only the odd first-fix re-anchor (tens of metres) may be skipped.
          expect(stats.gps!.skippedM).toBeLessThan(stats.distanceM * 0.02);
        }
      }
    }
  });

  it('removes a multipath excursion the filter accepted (consistent wrong fixes)', () => {
    const r = rng(3);
    const fixes: RawFix[] = [];
    // 600 s north at 1.4 m/s; for 15 s every fix is 60 m east with a "good" reported accuracy.
    for (let i = 0; i < 600; i++) {
      const off = i >= 200 && i < 215 ? 60 : 0;
      fixes.push({ lat: 46 + (1.4 * i + gaussian(r) * 4) / 111_320, lon: 8 + (off + gaussian(r) * 4) / K, t: i * 1000, acc: off ? 8 : 6 });
    }
    const { pts, clean, stats } = pipeline(fixes);
    const maxOff = (ps: TrackPoint[]) => Math.max(...ps.map((p) => Math.abs(p.lon - 8) * K));
    expect(maxOff(pts)).toBeGreaterThan(40); // the filter alone draws the excursion…
    expect(clean.excursions).toBe(1);
    expect(maxOff(clean.points)).toBeLessThan(12); // …the saved track doesn't
    expect(Math.abs(stats.distanceM - 1.4 * 599) / (1.4 * 599)).toBeLessThan(0.05);
  });

  it('does not count a bus ride when the walker forgets to stop recording', () => {
    const r = rng(8);
    const fixes: RawFix[] = [];
    let y = 0;
    // Walk 400 s, bus 300 s at 11 m/s (3.3 km), walk 800 s.
    for (let t = 0; t < 1500; t++) {
      y += t < 400 ? 1.4 : t < 700 ? 11 : 1.4;
      fixes.push({ lat: 46 + (y + gaussian(r) * 4) / 111_320, lon: 8 + (gaussian(r) * 4) / K, t: t * 1000, acc: 6 });
    }
    const walked = 1200 * 1.4;
    const { stats } = pipeline(fixes);
    expect(Math.abs(stats.distanceM - walked) / walked).toBeLessThan(0.08);
    expect(stats.gps!.skippedM).toBeGreaterThan(3000);
    expect(stats.avgPaceSPerKm).toBeGreaterThan(600); // still a walking pace
  });
});
