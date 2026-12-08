import fs from 'node:fs';
import path from 'node:path';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import type { PGlite } from '@electric-sql/pglite';

/** Folder under DOZU_DATA_DIR that holds the rotating database backups. */
export const DESKTOP_BACKUPS_DIRNAME = 'backups';

export type BackupKind = 'periodic' | 'exit' | 'manual';

const SUFFIX = '.tar.gz';
const PREFIX = 'dozu-';

/**
 * Writes `dumpDataDir('gzip')` to `<backupsDir>/dozu-<timestamp>-<kind>.tar.gz` (through a temp file and a
 * rename, so a crash never leaves a half-written backup that looks complete) and then deletes all but
 * the newest `keep`. Only Node's promise-based fs is used: `fs.cpSync` silently fails on Node 22 for
 * Windows when a path has non-ASCII characters (planning/desktop/prototypes/pglite/FINDINGS.md).
 */
export async function writeBackup(client: PGlite, backupsDir: string, kind: BackupKind, keep: number): Promise<string> {
    await fs.promises.mkdir(backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(backupsDir, `${PREFIX}${stamp}-${kind}${SUFFIX}`);
    const temp = `${file}.tmp`;
    const dump = await client.dumpDataDir('gzip');
    await fs.promises.writeFile(temp, Buffer.from(await dump.arrayBuffer()));
    await fs.promises.rename(temp, file);
    await rotateBackups(backupsDir, keep);
    return file;
}

/** Complete backups, newest first. Names sort by time. Leftover `.tmp` files are not backups. */
export async function listBackups(backupsDir: string): Promise<string[]> {
    let names: string[];
    try {
        names = await fs.promises.readdir(backupsDir);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
    }
    return names
        .filter(n => n.startsWith(PREFIX) && n.endsWith(SUFFIX))
        .sort()
        .reverse()
        .map(n => path.join(backupsDir, n));
}

async function rotateBackups(backupsDir: string, keep: number): Promise<void> {
    const all = await listBackups(backupsDir);
    for (const stale of all.slice(Math.max(1, keep))) await fs.promises.rm(stale, { force: true });
    for (const name of await fs.promises.readdir(backupsDir)) {
        if (name.endsWith(`${SUFFIX}.tmp`)) await fs.promises.rm(path.join(backupsDir, name), { force: true });
    }
}

/**
 * Reads a backup for loadDataDir. The gzip stream is checked end to end first: PGlite reports a corrupt archive
 * as an unhandled rejection, which would take the whole Local Service down instead of failing this one backup.
 */
export async function readBackup(file: string): Promise<Blob> {
    await pipeline(
        fs.createReadStream(file),
        createGunzip(),
        new Writable({ write: (_chunk, _encoding, done) => done() }),
    );
    return new Blob([await fs.promises.readFile(file)], { type: 'application/gzip' });
}
