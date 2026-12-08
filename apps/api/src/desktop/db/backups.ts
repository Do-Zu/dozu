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
 * the newest `keep` of the same kind (never the one just written). Only Node's promise-based fs is used: `fs.cpSync` silently fails on Node 22 for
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
    await rotateBackups(backupsDir, kind, keep, file);
    return file;
}

/**
 * Complete backups, newest first by file time (the name's clock can be wrong: a system clock set back would
 * otherwise make the newest backup look oldest). Leftover `.tmp` files are not backups.
 */
export async function listBackups(backupsDir: string, kind?: BackupKind): Promise<string[]> {
    let names: string[];
    try {
        names = await fs.promises.readdir(backupsDir);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
    }
    const wanted = names.filter(n => n.startsWith(PREFIX) && n.endsWith(kind ? `-${kind}${SUFFIX}` : SUFFIX));
    const dated = await Promise.all(
        wanted.map(async name => ({ name, mtimeMs: (await fs.promises.stat(path.join(backupsDir, name))).mtimeMs }))
    );
    return dated
        .sort((a, b) => b.mtimeMs - a.mtimeMs || (a.name < b.name ? 1 : -1))
        .map(d => path.join(backupsDir, d.name));
}

/** Each kind is rotated on its own, so a run of periodic backups can never push out the last exit backup. */
async function rotateBackups(backupsDir: string, kind: BackupKind, keep: number, justWritten: string): Promise<void> {
    const sameKind = (await listBackups(backupsDir, kind)).filter(f => f !== justWritten);
    for (const stale of sameKind.slice(Math.max(1, keep) - 1)) await fs.promises.rm(stale, { force: true });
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
