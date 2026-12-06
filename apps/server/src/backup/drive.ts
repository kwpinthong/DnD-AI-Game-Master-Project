import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { listBackups, listGameEndBackups } from './backup.ts';

/**
 * ISK-108: copies of the backup files into one Google Drive folder, over plain `fetch` (OAuth refresh token of
 * Nok's account, no googleapis). Errors carry only the HTTP status, never a response body or a credential.
 */

export interface DriveConfig {
  folderId: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** Drive API origin (tests point it at a fake HTTP server). */
  baseUrl?: string;
  tokenUrl?: string;
}

export interface DriveFile {
  id: string;
  name: string;
  size?: number;
}

export interface DriveClient {
  list(): Promise<DriveFile[]>;
  upload(path: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export function createDriveClient(config: DriveConfig): DriveClient {
  const base = config.baseUrl ?? 'https://www.googleapis.com';
  const tokenUrl = config.tokenUrl ?? 'https://oauth2.googleapis.com/token';
  const secrets = [config.clientId, config.clientSecret, config.refreshToken].filter((s) => s.length > 0);
  const scrub = (text: string) => secrets.reduce((t, s) => t.split(s).join('***'), text);

  async function call(what: string, url: string, init: RequestInit): Promise<Response> {
    let response: Response;
    try {
      // timeout: upload() shares the backup chain, a hung Drive must not stall backups or shutdown (abort goes through scrub)
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(120_000) });
    } catch (error) {
      throw new Error(scrub(`drive ${what} failed: ${error instanceof Error ? error.message : String(error)}`));
    }
    if (!response.ok) throw new Error(`drive ${what} failed: HTTP ${response.status}`);
    return response;
  }

  async function token(): Promise<string> {
    const body = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    });
    const response = await call('auth', tokenUrl, { method: 'POST', body });
    return ((await response.json()) as { access_token: string }).access_token;
  }

  const auth = async () => ({ authorization: `Bearer ${await token()}` });

  return {
    async list() {
      // shortcut: list reads one page (1000 files), add nextPageToken when the folder nears 1000
      const q = `'${config.folderId}' in parents and trashed = false`;
      const url = `${base}/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id,name,size)', pageSize: '1000' })}`;
      const response = await call('list', url, { headers: await auth() });
      const files = ((await response.json()) as { files?: { id: string; name: string; size?: string }[] }).files ?? [];
      return files.map((f) => ({ id: f.id, name: f.name, ...(f.size === undefined ? {} : { size: Number(f.size) }) }));
    },
    async upload(path) {
      // resumable (the DB can pass 5 MB): step 1 opens a session with the metadata, step 2 PUTs the bytes at its Location
      const headers = await auth();
      const start = await call('upload', `${base}/upload/drive/v3/files?uploadType=resumable`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ name: basename(path), parents: [config.folderId] }),
      });
      const location = start.headers.get('location');
      if (!location) throw new Error('drive upload failed: no session location');
      await call('upload', location, { method: 'PUT', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: readFileSync(path) });
    },
    async remove(id) {
      await call('delete', `${base}/drive/v3/files/${encodeURIComponent(id)}`, { method: 'DELETE', headers: await auth() });
    },
  };
}

/**
 * Uploads every local backup (rotation and end-of-game) whose name Drive does not have yet, then keeps only the
 * newest `keep` rotation files on Drive. End-of-game files are never deleted from Drive. Returns uploaded names.
 */
export async function syncBackupsToDrive(drive: DriveClient, dir: string, keep: number): Promise<string[]> {
  const remote = await drive.list();
  const have = new Set(remote.map((f) => f.name));
  const uploaded: string[] = [];
  for (const path of [...listBackups(dir), ...listGameEndBackups(dir)].reverse()) {
    const name = basename(path);
    if (have.has(name)) continue;
    await drive.upload(path);
    uploaded.push(name);
  }
  const rotation = (uploaded.length > 0 ? await drive.list() : remote)
    .filter((f) => f.name.startsWith('isekai-') && f.name.endsWith('.sqlite'))
    .sort((a, b) => b.name.localeCompare(a.name));
  for (const file of rotation.slice(keep)) await drive.remove(file.id);
  return uploaded;
}
