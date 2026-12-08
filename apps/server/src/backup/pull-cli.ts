import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { integrityProblems, pruneBackups } from './backup.ts';

/**
 * `pnpm db:pull --dest <folder>`: copies the server's backups from the Railway volume to this computer (offsite
 * copy without a cloud account). Runs `railway ssh` (Railway CLI, logged in), so it works only where the CLI is.
 * Every file is checked (size + integrity_check) before it gets its real name; the newest `--keep` rotation files
 * are kept, end-of-game files always. Run it from the OS task scheduler; a failure exits 1 and the next run retries.
 */

export interface RemoteFile {
  name: string;
  size: number;
}

const BACKUP_FILE = /^(isekai|gameend)-[\w.-]+\.sqlite$/;

/** Files of `ls -ln <dir>` that are finished backups (no `.tmp` leftovers, no other files). */
export function parseListing(text: string): RemoteFile[] {
  return text
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((cols) => cols.length >= 9 && cols[0]!.startsWith('-') && BACKUP_FILE.test(cols.at(-1)!))
    .map((cols) => ({ name: cols.at(-1)!, size: Number(cols[4]) }));
}

/** What to fetch: the newest `keep` rotation files and every end-of-game file that is not here yet. */
export function pickDownloads(remote: RemoteFile[], have: (name: string) => boolean, keep: number): RemoteFile[] {
  const rotation = remote.filter((f) => f.name.startsWith('isekai-')).sort((a, b) => b.name.localeCompare(a.name)).slice(0, keep);
  const gameEnd = remote.filter((f) => f.name.startsWith('gameend-'));
  return [...rotation, ...gameEnd].filter((f) => !have(f.name));
}

function main(): void {
  const { values } = parseArgs({
    options: {
      dest: { type: 'string' },
      project: { type: 'string' },
      environment: { type: 'string', default: 'production' },
      service: { type: 'string', default: '@isekai/server' },
      'remote-dir': { type: 'string', default: '/data/backups' },
      keep: { type: 'string', default: '28' },
      railway: { type: 'string', default: 'railway' },
    },
  });
  if (!values.dest || !values.project) throw new Error('usage: db:pull --dest <folder> --project <railway project id> [--environment] [--service] [--keep 28] [--railway <path to railway(.exe)>]');
  const keep = Number(values.keep);
  if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep must be a whole number, 1 or more');
  const dest = resolve(values.dest);
  mkdirSync(dest, { recursive: true });
  const bin = values.railway;

  const ssh = (...command: string[]): string => {
    const run = spawnSync(bin, ['ssh', '-p', values.project!, '-e', values.environment, '-s', values.service, '--', ...command], {
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      // shortcut: the npm install of the CLI is railway.cmd, which Windows runs only through a shell; args here have no shell metacharacters
      shell: process.platform === 'win32' && !bin.toLowerCase().endsWith('.exe'),
      timeout: 10 * 60_000,
    });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`railway ssh ${command[0]} exited ${run.status}: ${(run.stderr ?? '').trim().split('\n').at(-1) ?? ''}`);
    return run.stdout;
  };

  const remote = parseListing(ssh('ls', '-ln', values['remote-dir']));
  const todo = pickDownloads(remote, (name) => existsSync(join(dest, name)), keep);
  let failed = 0;
  for (const file of todo) {
    const part = join(dest, `${file.name}.part`);
    try {
      const data = Buffer.from(ssh('base64', '-w0', `${values['remote-dir']}/${file.name}`).trim(), 'base64');
      if (data.length !== file.size) throw new Error(`size ${data.length} != ${file.size}`);
      writeFileSync(part, data);
      const problems = integrityProblems(part);
      if (problems.length > 0) throw new Error(`integrity_check: ${problems.join('; ')}`);
      renameSync(part, join(dest, file.name));
      console.log(`[pull] ${file.name} (${file.size} bytes)`);
    } catch (error) {
      failed++;
      rmSync(part, { force: true });
      console.error(`[pull] ${file.name} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const removed = pruneBackups(dest, keep);
  console.log(`[pull] ${remote.length} on server, ${todo.length - failed} pulled, ${failed} failed, removed ${removed.length} old, into ${dest}`);
  if (failed > 0) process.exit(1);
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(`[pull] failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
