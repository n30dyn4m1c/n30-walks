import { describe, expect, it } from 'vitest';
import { DriveClient, DRIVE_FOLDER_NAME, multipartBody, qString } from './googleDrive';

type Call = { url: string; method: string; auth?: string; body?: string };

/** A tiny fake Drive: files by id, query support for the two queries the client makes. */
function fakeDrive(initial: { id: string; name: string; mimeType?: string; parents?: string[] }[] = [], failFirst401 = false) {
  const files = new Map(initial.map((f) => [f.id, { parents: [], mimeType: 'text/plain', ...f }]));
  const calls: Call[] = [];
  let n = 0, unauthorized = failFirst401;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fetchFn = async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const auth = (init.headers as Record<string, string>)?.Authorization;
    const body = init.body instanceof Blob ? await init.body.text() : (init.body as string | undefined);
    calls.push({ url, method, auth, body });
    if (unauthorized) { unauthorized = false; return json(401, { error: { message: 'expired' } }); }
    const u = new URL(url);
    if (method === 'GET') {
      const q = u.searchParams.get('q')!;
      const name = /name='((?:[^'\\]|\\.)*)'/.exec(q)![1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      const parent = /'([^']+)' in parents/.exec(q)?.[1];
      const folder = q.includes('google-apps.folder');
      const hits = [...files.values()].filter((f) => f.name === name && (!parent || f.parents.includes(parent)) && (!folder || f.mimeType.includes('folder')));
      return json(200, { files: hits.slice(0, 1).map(({ id, name }) => ({ id, name })) });
    }
    const meta = JSON.parse(u.pathname.startsWith('/upload') ? /\r\n\r\n(\{.*?\})\r\n/s.exec(body!)![1] : body!);
    const id = u.pathname.split('/files/')[1] ?? `id${++n}`;
    files.set(id, { ...files.get(id), id, ...meta, parents: meta.parents ?? files.get(id)?.parents ?? [] });
    return json(200, { id, name: meta.name, webViewLink: `https://drive.example/${id}` });
  };
  return { files, calls, fetchFn };
}

const token = async () => 'tok';

describe('Google Drive client', () => {
  it('creates the Stride folder once, then uploads into it', async () => {
    const d = fakeDrive();
    const c = new DriveClient(token, d.fetchFn);
    const a = await c.upload('a.gpx', '<gpx/>', 'application/gpx+xml');
    await c.upload('b.gpx', '<gpx/>', 'application/gpx+xml');
    const folders = [...d.files.values()].filter((f) => f.mimeType.includes('folder'));
    expect(folders).toHaveLength(1);
    expect(folders[0].name).toBe(DRIVE_FOLDER_NAME);
    expect(d.files.get(a.id)!.parents).toEqual([folders[0].id]);
    expect(d.calls.every((x) => x.auth === 'Bearer tok')).toBe(true);
    expect(d.calls.filter((x) => x.url.includes('google-apps.folder'))).toHaveLength(1); // folder id cached
  });

  it('reuses an existing folder and replaces a same-named file instead of duplicating it', async () => {
    const d = fakeDrive([{ id: 'F', name: DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }, { id: 'X', name: "Bob's walk.gpx", parents: ['F'] }]);
    const c = new DriveClient(token, d.fetchFn);
    const r = await c.upload("Bob's walk.gpx", 'new', 'application/gpx+xml');
    expect(r.id).toBe('X');
    expect(d.calls.at(-1)!.method).toBe('PATCH');
    expect(d.files.size).toBe(2);
  });

  it('retries once with a fresh token after a 401', async () => {
    const d = fakeDrive([], true);
    let cleared = 0;
    const c = new DriveClient(token, d.fetchFn, () => { cleared++; });
    await c.upload('a.json', '{}', 'application/json');
    expect(cleared).toBe(1);
  });

  it('builds a valid multipart body and escapes query strings', async () => {
    const body = await multipartBody({ name: 'x' }, 'DATA', 'text/csv', 'B').text();
    expect(body).toBe('--B\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"x"}\r\n--B\r\nContent-Type: text/csv\r\n\r\nDATA\r\n--B--');
    expect(qString("it's a\\b")).toBe("'it\\'s a\\\\b'");
  });
});
