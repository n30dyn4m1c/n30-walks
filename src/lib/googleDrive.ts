/**
 * Save walk records and backups straight to the user's Google Drive.
 *
 * Privacy and security:
 *  - Only ever runs when the user taps a Drive button. Nothing syncs in the background.
 *  - Scope `drive.file`: Stride can only see and change files it created itself,
 *    never the rest of the user's Drive.
 *  - The OAuth client ID comes from the build environment (VITE_GOOGLE_CLIENT_ID).
 *    It is a public identifier, not a secret; there is no client secret and no
 *    server. Without it the Drive buttons are hidden.
 *  - The access token lives in memory only (about an hour) and is never stored.
 *
 * Web / PWA only. Google blocks OAuth inside embedded WebViews, so the native
 * apps save to Drive through the system share sheet instead (see share.ts).
 */
import { isNative } from '../tracking/providers';

export const DRIVE_FOLDER_NAME = 'Stride walks';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

const clientId = (): string | undefined => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || undefined;

/** Direct Drive upload is offered only on the web build with a configured client ID. */
export function driveAvailable(): boolean {
  return !!clientId() && !isNative() && typeof window !== 'undefined';
}

export class DriveError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'DriveError'; }
}

// ---------------- auth (Google Identity Services token client) ----------------

interface TokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface GoogleOAuth2 {
  initTokenClient(c: {
    client_id: string; scope: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type?: string; message?: string }) => void;
  }): TokenClient;
  revoke?(token: string, done?: () => void): void;
}
declare global { interface Window { google?: { accounts?: { oauth2?: GoogleOAuth2 } } } }

let gisLoading: Promise<GoogleOAuth2> | null = null;

/** Load the Google sign-in script once. Call early (e.g. when a Drive sheet opens) so the popup isn't blocked. */
export function preloadDriveAuth(): Promise<GoogleOAuth2> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
  gisLoading ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    const s = Object.assign(document.createElement('script'), { src: GIS_SRC, async: true });
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google.accounts.oauth2) : reject(new Error('Google sign-in did not load')));
    s.onerror = () => { gisLoading = null; reject(new Error('Can’t reach Google sign-in. Check your connection.')); };
    document.head.appendChild(s);
  });
  return gisLoading;
}

let token: { value: string; exp: number } | null = null;

async function requestToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const id = clientId();
  if (!id) throw new Error('Google Drive isn’t set up in this build.');
  const oauth2 = await preloadDriveAuth();
  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: id,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) { reject(new Error(r.error_description || r.error || 'Google sign-in failed')); return; }
        token = { value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'cancelled' : e.message || 'Google sign-in failed')),
    });
    client.requestAccessToken();
  });
}

/** Forget the token (and revoke it with Google), and the cached folder: the next account may differ. */
export function disconnectDrive(): void {
  if (token) window.google?.accounts?.oauth2?.revoke?.(token.value);
  token = null;
  shared = null;
}

// ---------------- Drive REST client ----------------

export interface DriveFile { id: string; name: string; webViewLink?: string }
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Drive query string literal: backslashes and single quotes escaped. */
export const qString = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** multipart/related body: JSON metadata part + content part. */
export function multipartBody(metadata: object, content: string | Blob, mime: string, boundary: string): Blob {
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`;
  return new Blob([head, content, `\r\n--${boundary}--`]);
}

export class DriveClient {
  private folder: Promise<string> | null = null;
  constructor(private getToken: () => Promise<string>, private fetchFn: Fetch = (u, i) => fetch(u, i), private onUnauthorized: () => void = () => { token = null; }) {}

  private async call<T>(url: string, init: RequestInit = {}, retry = true): Promise<T> {
    const t = await this.getToken();
    const r = await this.fetchFn(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` } });
    if (r.status === 401 && retry) { this.onUnauthorized(); return this.call<T>(url, init, false); }
    if (!r.ok) {
      let msg = `Google Drive error ${r.status}`;
      try { msg = ((await r.json()) as { error?: { message?: string } }).error?.message || msg; } catch { /* not JSON */ }
      throw new DriveError(r.status, msg);
    }
    return r.json() as Promise<T>;
  }

  private async find(q: string): Promise<DriveFile | undefined> {
    const url = `${API}?q=${encodeURIComponent(`${q} and trashed=false`)}&fields=${encodeURIComponent('files(id,name,webViewLink)')}&spaces=drive&pageSize=1`;
    return (await this.call<{ files: DriveFile[] }>(url)).files[0];
  }

  /** The "Stride walks" folder (created on first use). drive.file only sees folders Stride made. */
  folderId(): Promise<string> {
    this.folder ??= (async () => {
      const found = await this.find(`name=${qString(DRIVE_FOLDER_NAME)} and mimeType=${qString(FOLDER_MIME)}`);
      if (found) return found.id;
      const made = await this.call<DriveFile>(`${API}?fields=id`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: DRIVE_FOLDER_NAME, mimeType: FOLDER_MIME }),
      });
      return made.id;
    })().catch((e) => { this.folder = null; throw e; });
    return this.folder;
  }

  /** Upload into the Stride folder. A file with the same name there is replaced (re-exports don't pile up). */
  async upload(name: string, content: string | Blob, mime: string): Promise<DriveFile> {
    const parent = await this.folderId();
    const existing = await this.find(`name=${qString(name)} and ${qString(parent)} in parents`);
    const boundary = `stride${Math.random().toString(36).slice(2)}`;
    const fields = encodeURIComponent('id,name,webViewLink');
    const headers = { 'Content-Type': `multipart/related; boundary=${boundary}` };
    if (existing) {
      return this.call<DriveFile>(`${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=${fields}`, {
        method: 'PATCH', headers, body: multipartBody({ name, mimeType: mime }, content, mime, boundary),
      });
    }
    return this.call<DriveFile>(`${UPLOAD}?uploadType=multipart&fields=${fields}`, {
      method: 'POST', headers, body: multipartBody({ name, mimeType: mime, parents: [parent] }, content, mime, boundary),
    });
  }
}

let shared: DriveClient | null = null;
/** Client for the signed-in user (signs in on first use; must start from a tap). */
export function drive(): DriveClient {
  shared ??= new DriveClient(requestToken);
  return shared;
}

/** User-facing message for a Drive failure ('' when the user just closed the sign-in popup). */
export function driveErrorMessage(e: unknown): string {
  const m = (e as Error)?.message ?? String(e);
  if (m === 'cancelled') return '';
  if (e instanceof DriveError && e.status === 403) return `Google Drive refused the upload: ${m}`;
  return `Couldn’t save to Google Drive: ${m}`;
}
