/** GPX 1.1 import / export (tracks and routes). */
import type { TrackPoint } from '../types';

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]!));

const trkpt = (p: TrackPoint) =>
  `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time></trkpt>`;

/**
 * GPX 1.1 track. Manual pauses split the track into separate <trkseg>s (the
 * GPX convention), so other apps don't draw or count the paused stretch, and
 * re-importing the file restores the pauses (see parseGpx).
 */
export function trackToGpx(name: string, points: TrackPoint[], opts: { pauses?: [number, number][]; notes?: string } = {}): string {
  const pauses = opts.pauses ?? [];
  const segs: TrackPoint[][] = [];
  for (const p of points) {
    const prev = segs.at(-1)?.at(-1);
    if (!prev || pauses.some(([a, b]) => prev.t < b && p.t > a)) segs.push([p]);
    else segs[segs.length - 1].push(p);
  }
  const body = segs.map((seg) => `    <trkseg>\n${seg.map(trkpt).join('\n')}\n    </trkseg>`).join('\n');
  const time = points.length ? `<time>${new Date(points[0].t).toISOString()}</time>` : '';
  const desc = opts.notes ? `<desc>${esc(opts.notes)}</desc>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Stride" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name>${desc}${time}</metadata>
  <trk><name>${esc(name)}</name>${desc}<type>walking</type>
${body}
  </trk>
</gpx>
`;
}

export function routeToGpx(name: string, coords: [number, number][]): string {
  const pts = coords.map(([lon, lat]) => `    <rtept lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Stride" xmlns="http://www.topografix.com/GPX/1/1">
  <rte><name>${esc(name)}</name>
${pts}
  </rte>
</gpx>`;
}

export interface ParsedGpx {
  name: string;
  /** Points with timestamps (track) — empty if the file has no times */
  points: TrackPoint[];
  /** Plain geometry [lon, lat] (track or route) */
  coords: [number, number][];
  hasTime: boolean;
  /** Gaps between <trkseg>s of a timed track, as pause intervals [endOfSegment, startOfNext]. */
  pauses: [number, number][];
}

/** Parse GPX using DOMParser (browser). Accepts trk/trkseg/trkpt, rte/rtept, or wpt. */
export function parseGpx(xml: string): ParsedGpx {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Not a valid GPX file');
  const name = doc.querySelector('trk > name, rte > name, metadata > name')?.textContent?.trim() || 'Imported route';
  let nodes = Array.from(doc.getElementsByTagName('trkpt'));
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('rtept'));
  if (!nodes.length) nodes = Array.from(doc.getElementsByTagName('wpt'));
  const points: TrackPoint[] = [];
  const coords: [number, number][] = [];
  let hasTime = nodes.length > 0;
  const segStarts = new Set(Array.from(doc.getElementsByTagName('trkseg')).slice(1).map((seg) => seg.getElementsByTagName('trkpt')[0]).filter(Boolean));
  const breaks: number[] = [];
  for (const n of nodes) {
    const lat = parseFloat(n.getAttribute('lat') || '');
    const lon = parseFloat(n.getAttribute('lon') || '');
    if (!isFinite(lat) || !isFinite(lon)) continue;
    if (segStarts.has(n) && points.length) breaks.push(points.length);
    coords.push([lon, lat]);
    const ele = parseFloat(n.getElementsByTagName('ele')[0]?.textContent || '');
    const timeStr = n.getElementsByTagName('time')[0]?.textContent;
    const t = timeStr ? Date.parse(timeStr) : NaN;
    if (!isFinite(t)) hasTime = false;
    points.push({ lat, lon, t: isFinite(t) ? t : 0, ...(isFinite(ele) ? { ele } : {}) });
  }
  if (coords.length < 2) throw new Error('GPX file contains fewer than 2 points');
  const pauses: [number, number][] = hasTime
    ? breaks.map((i) => [points[i - 1].t, points[i].t] as [number, number]).filter(([a, b]) => b > a)
    : [];
  return { name, points: hasTime ? points : [], coords, hasTime, pauses };
}
