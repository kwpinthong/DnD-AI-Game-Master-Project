import type Database from 'better-sqlite3';
import { statSync } from 'node:fs';
import { backupDatabase, listBackups, pruneBackups, type BackupResult } from './backup.ts';
import { createDriveClient, syncBackupsToDrive, type DriveConfig } from './drive.ts';

export interface BackupConfig {
  /** Where the copies go; on Railway inside the volume (/data/backups). */
  dir: string;
  intervalMs: number;
  /** How many of the newest copies are kept. */
  keep: number;
  /** ISK-108: Google Drive folder the copies are uploaded to; none = no upload. */
  drive?: DriveConfig;
}

export interface BackupSchedule {
  /** Stops the timer, waits for a running backup, then takes the shutdown one. */
  stop(): Promise<void>;
  last(): BackupResult | undefined;
  /** Backups this schedule finished. */
  taken(): number;
  /**
   * Q-185: one copy right after a game ended (finale / game_over), named `gameend-...` and kept outside the
   * rotation. Queued behind a running backup; a failure is logged and the game is not affected.
   */
  gameEnded(gameId: string, status: 'finale' | 'game_over'): Promise<void>;
}

export interface BackupScheduleOptions extends BackupConfig {
  sqlite: Database.Database;
  /** Names the files (epoch ms). */
  now: () => number;
  /** One line per backup: path, size, time. Never data from the DB. */
  log: (line: string) => void;
}

/**
 * The backup job inside the server process (GEN-037): one right after start unless the newest copy is
 * younger than the interval (restarts do not pile up copies), then one per interval, and one at shutdown.
 * A failed backup is logged and the game goes on; the next interval tries again.
 */
export function startBackupSchedule(options: BackupScheduleOptions): BackupSchedule {
  let running: Promise<void> = Promise.resolve();
  let last: BackupResult | undefined;
  let taken = 0;
  let stopped = false;

  const drive = options.drive ? createDriveClient(options.drive) : undefined;
  if (!drive) options.log('[backup] Google Drive upload skipped (GDRIVE_FOLDER_ID not set)');

  /** A failed upload is logged and the next backup retries it (it still has no copy on Drive). */
  async function upload(): Promise<void> {
    if (!drive) return;
    try {
      const names = await syncBackupsToDrive(drive, options.dir, options.keep);
      if (names.length > 0) options.log(`[backup] drive: uploaded ${names.join(', ')}`);
    } catch (error) {
      options.log(`[backup] drive: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  function run(reason: string): Promise<void> {
    running = running.then(async () => {
      try {
        const result = await backupDatabase(options.sqlite, options.dir, options.now());
        last = result;
        taken++;
        const removed = pruneBackups(options.dir, options.keep);
        options.log(`[backup] ${reason}: ${result.path} (${result.bytes} bytes, ${result.tookMs} ms), removed ${removed.length} old`);
      } catch (error) {
        options.log(`[backup] ${reason} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      await upload();
    });
    return running;
  }

  const newest = listBackups(options.dir)[0];
  const age = newest === undefined ? Infinity : Date.now() - statSync(newest).mtimeMs;
  const first = age >= options.intervalMs ? setTimeout(() => void run('start'), 0) : undefined;
  const timer = setInterval(() => {
    if (!stopped) void run('scheduled');
  }, options.intervalMs);
  // no start backup: still retry files left over from a failed upload
  if (!first) running = running.then(upload);
  first?.unref();
  timer.unref();

  return {
    async stop() {
      if (stopped) return running;
      stopped = true;
      if (first) clearTimeout(first);
      clearInterval(timer);
      await run('shutdown');
    },
    last: () => last,
    taken: () => taken,
    gameEnded(gameId, status) {
      running = running.then(async () => {
        try {
          const result = await backupDatabase(options.sqlite, options.dir, options.now(), { gameEnd: { gameId, status } });
          options.log(`[backup] game end (${status}) game=${gameId}: ${result.path} (${result.bytes} bytes, ${result.tookMs} ms)`);
        } catch (error) {
          options.log(`[backup] game end (${status}) game=${gameId} failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        await upload();
      });
      return running;
    },
  };
}
