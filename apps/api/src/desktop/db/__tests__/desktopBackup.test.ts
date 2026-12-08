import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { openDesktopDatabase, DESKTOP_DATABASE_DIRNAME, type DesktopDatabase } from '@/desktop/db/desktopDatabase';
import { DataDirLockedError, DATA_DIR_LOCK_FILENAME } from '@/desktop/db/dataDirLock';
import { DESKTOP_BACKUPS_DIRNAME } from '@/desktop/db/backups';

jest.setTimeout(180_000);

// Non-ASCII on purpose: the Learner's profile folder may contain one (ADR 0008).
let dataDir: string;
const open: DesktopDatabase[] = [];
const launch = async (options: Partial<Parameters<typeof openDesktopDatabase>[0]> = {}) => {
    const database = await openDesktopDatabase({ dataDir, openRetryDelayMs: 0, ...options });
    open.push(database);
    return database;
};
const closeAll = async () => {
    while (open.length) await open.pop()!.close();
};
const backupFiles = () =>
    fs.existsSync(path.join(dataDir, DESKTOP_BACKUPS_DIRNAME))
        ? fs.readdirSync(path.join(dataDir, DESKTOP_BACKUPS_DIRNAME)).filter(f => f.endsWith('.tar.gz'))
        : [];

/** Row count of every table in the public schema, as one comparable object. */
const rowCounts = async (database: DesktopDatabase): Promise<Record<string, number>> => {
    const tables = (
        await database.client.query<{ table_name: string }>(
            `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`
        )
    ).rows;
    const counts: Record<string, number> = {};
    for (const { table_name } of tables) {
        counts[table_name] = (await database.client.query<{ n: number }>(`select count(*)::int as n from "${table_name}"`)).rows[0].n;
    }
    return counts;
};

const seed = async (database: DesktopDatabase, topics: number) => {
    await database.db.execute(sql`insert into users (email, username, password_hash) values ('học viên@local', 'learner', 'x')`);
    for (let i = 0; i < topics; i++) {
        await database.db.execute(sql`insert into topics (user_id, name) values (1, ${'Chủ đề ' + i})`);
    }
};

beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-sao-lưu-'));
});
afterEach(async () => {
    await closeAll();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('only one process owns the database folder', () => {
    it('refuses a second open while the first is open, and does not touch the database', async () => {
        const first = await launch();
        await seed(first, 3);

        await expect(openDesktopDatabase({ dataDir })).rejects.toBeInstanceOf(DataDirLockedError);

        expect((await first.client.query(`select count(*)::int as n from topics`)).rows).toEqual([{ n: 3 }]);
    });

    it('lets the next launch open once the first has closed', async () => {
        await (await launch()).close();
        open.length = 0;
        await launch();
    });

    it('reopens after a crash that left the lock file behind', async () => {
        const first = await launch();
        await seed(first, 2);
        await first.backupNow();
        // Simulate a hard kill: the lock file stays, its owner pid is gone.
        const lockFile = path.join(dataDir, DATA_DIR_LOCK_FILENAME);
        const record = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
        await first.close();
        open.length = 0;
        fs.writeFileSync(lockFile, JSON.stringify({ ...record, pid: 2 ** 22 + 12345 }));

        const second = await launch();

        expect(second.recoveredStaleLock).toBe(true);
        expect((await second.client.query(`select count(*)::int as n from topics`)).rows).toEqual([{ n: 2 }]);
    });

    it('releases the lock when opening fails, so a retry is not blocked', async () => {
        await expect(openDesktopDatabase({ dataDir, migrationsFolder: path.join(dataDir, 'nope') })).rejects.toThrow();
        expect(fs.existsSync(path.join(dataDir, DATA_DIR_LOCK_FILENAME))).toBe(false);
    });
});

describe('backups', () => {
    it('backupNow writes a gzip tarball under <dataDir>/backups', async () => {
        const database = await launch();

        const file = await database.backupNow();

        expect(path.dirname(file)).toBe(path.join(dataDir, DESKTOP_BACKUPS_DIRNAME));
        expect(fs.readFileSync(file).subarray(0, 2)).toEqual(Buffer.from([0x1f, 0x8b]));
        expect(backupFiles()).toHaveLength(1);
    });

    it('keeps only the newest N backups of a kind', async () => {
        const database = await launch({ backup: { keepManual: 2 } });
        const written: string[] = [];
        for (let i = 0; i < 4; i++) written.push(path.basename(await database.backupNow()));

        expect(backupFiles().sort()).toEqual(written.slice(2).sort());
    });

    it('takes a backup on its own every interval', async () => {
        await launch({ backup: { intervalMs: 300 } });
        const deadline = Date.now() + 60_000;
        while (backupFiles().length < 2 && Date.now() < deadline) await new Promise(r => setTimeout(r, 200));
        expect(backupFiles().length).toBeGreaterThanOrEqual(2);
    });

    it('takes a backup on clean exit', async () => {
        const database = await launch({ backup: { intervalMs: 3_600_000 } });
        expect(backupFiles()).toHaveLength(0);

        await database.close();
        open.length = 0;

        expect(backupFiles()).toHaveLength(1);
        expect(fs.existsSync(path.join(dataDir, DATA_DIR_LOCK_FILENAME))).toBe(false);
    });

    it('starts a new Learner empty, without restoring, when the database folder does not exist yet', async () => {
        const database = await launch();
        await seed(database, 2);
        await database.backupNow();
        await database.close();
        open.length = 0;
        fs.rmSync(path.join(dataDir, DESKTOP_DATABASE_DIRNAME), { recursive: true, force: true });

        const fresh = await launch();

        expect(fresh.restoredFrom).toBeUndefined();
        expect((await rowCounts(fresh)).topics).toBe(0);
    });
});

describe('a database that fails to open for a reason that is not damage', () => {
    const failing = (error: Error, times: number) => {
        let calls = 0;
        const real = jest.requireActual('@electric-sql/pglite').PGlite;
        return {
            calls: () => calls,
            openClient: async (dir: string, blob?: Blob) => {
                if (++calls <= times) throw error;
                return real.create({ dataDir: dir, ...(blob ? { loadDataDir: blob } : {}), extensions: { vector: (await import('@electric-sql/pglite-pgvector')).vector } });
            },
        };
    };

    it('does not restore a backup over an intact database when a file is locked by another program (EBUSY)', async () => {
        const database = await launch({ backup: false });
        await seed(database, 3);
        await database.backupNow();
        await seed2(database); // newer than the backup
        await database.close();
        open.length = 0;

        const busy = failing(Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }), 99);
        await expect(openDesktopDatabase({ dataDir, openClient: busy.openClient, openRetryDelayMs: 0 })).rejects.toThrow(/EBUSY/);

        expect(fs.readdirSync(dataDir).filter(f => f.includes('.damaged-'))).toEqual([]);
        expect(fs.existsSync(path.join(dataDir, DATA_DIR_LOCK_FILENAME))).toBe(false);
        const reopened = await launch({ backup: false });
        expect((await rowCounts(reopened)).topics).toBe(4); // the row newer than the backup is still there
        expect(reopened.restoredFrom).toBeUndefined();
    });

    it('opens normally when a second attempt succeeds, without touching the backups', async () => {
        const database = await launch({ backup: false });
        await seed(database, 3);
        await database.backupNow();
        await database.close();
        open.length = 0;

        const flaky = failing(new Error('PGlite failed to initialize properly'), 1);
        const again = await launch({ openClient: flaky.openClient, openRetryDelayMs: 0 });

        expect(flaky.calls()).toBe(2);
        expect(again.restoredFrom).toBeUndefined();
        expect((await rowCounts(again)).topics).toBe(3);
        expect(fs.readdirSync(dataDir).filter(f => f.includes('.damaged-'))).toEqual([]);
    });
});

describe('backups: rotation, clock and shutdown', () => {
    it('keeps exit backups apart from periodic ones, so a run of periodic backups cannot push them out', async () => {
        const first = await launch();
        await first.close(); // takes an exit backup
        open.length = 0;
        const exitBackups = () => backupFiles().filter(f => f.endsWith('-exit.tar.gz'));
        expect(exitBackups()).toHaveLength(1);

        await launch({ backup: { intervalMs: 150, keep: 2 } });
        const deadline = Date.now() + 90_000;
        while (backupFiles().filter(f => f.endsWith('-periodic.tar.gz')).length < 2 && Date.now() < deadline) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 2000)); // let more periodic ones come and go

        expect(backupFiles().filter(f => f.endsWith('-periodic.tar.gz'))).toHaveLength(2);
        expect(exitBackups()).toHaveLength(1);
    });

    it('never deletes the backup it just wrote, even when the system clock was set back', async () => {
        const database = await launch({ backup: { keepManual: 1 } });
        const dir = path.join(dataDir, DESKTOP_BACKUPS_DIRNAME);
        fs.mkdirSync(dir, { recursive: true });
        const future = path.join(dir, 'dozu-2999-01-01T00-00-00-000Z-manual.tar.gz'); // named "newer" than the real clock
        fs.writeFileSync(future, 'from a clock that ran ahead');
        const old = new Date(Date.now() - 3_600_000);
        fs.utimesSync(future, old, old);

        const written = await database.backupNow();

        expect(fs.existsSync(written)).toBe(true);
        expect(fs.existsSync(future)).toBe(false);
    });

    it('refuses a backup request once the database is closed', async () => {
        const database = await launch({ backup: false });
        await database.close();
        open.length = 0;
        await expect(database.backupNow()).rejects.toThrow(/closed/i);
    });
});

describe('a migration that fails right after a restore', () => {
    it('says the database was just restored from a backup', async () => {
        const database = await launch({ backup: false });
        await database.backupNow();
        await database.close();
        open.length = 0;
        fs.writeFileSync(path.join(dataDir, DESKTOP_DATABASE_DIRNAME, 'global', 'pg_control'), Buffer.alloc(8192, 7));

        const failure = openDesktopDatabase({ dataDir, migrationsFolder: path.join(dataDir, 'no-migrations-here'), openRetryDelayMs: 0 });

        await expect(failure).rejects.toThrow(/restored from the backup .*\.tar\.gz/s);
    });
});

describe('a database that fails to open', () => {
    const corruptDatabase = () =>
        fs.writeFileSync(path.join(dataDir, DESKTOP_DATABASE_DIRNAME, 'global', 'pg_control'), Buffer.alloc(8192, 7));

    it('is replaced by the newest backup, the damaged folder is kept aside, row counts are identical', async () => {
        const database = await launch({ backup: false });
        await seed(database, 5);
        const before = await rowCounts(database);
        await database.backupNow();
        await seed2(database);
        await database.close(); // no backup of the later row: backups are disabled on exit
        open.length = 0;
        corruptDatabase();

        const restored = await launch();

        expect(restored.restoredFrom).toMatch(/\.tar\.gz$/);
        expect(await rowCounts(restored)).toEqual(before);
        const aside = fs.readdirSync(dataDir).filter(f => f.startsWith(`${DESKTOP_DATABASE_DIRNAME}.damaged-`));
        expect(aside).toHaveLength(1);
    });

    it('falls back to an older backup when the newest is unreadable', async () => {
        const database = await launch({ backup: false });
        await seed(database, 2);
        const good = await database.backupNow();
        const newest = path.join(path.dirname(good), 'dozu-9999-12-31T00-00-00-000Z-periodic.tar.gz');
        fs.writeFileSync(newest, 'not a tarball');
        const future = new Date(Date.now() + 60_000);
        fs.utimesSync(newest, future, future); // newest by time
        await database.close();
        open.length = 0;
        corruptDatabase();

        const restored = await launch();

        expect(restored.restoredFrom).toBe(good);
        expect((await rowCounts(restored)).topics).toBe(2);
    });

    it('treats a database folder that lost PG_VERSION as damaged instead of silently starting empty', async () => {
        const database = await launch({ backup: false });
        await seed(database, 4);
        await database.backupNow();
        await database.close();
        open.length = 0;
        fs.rmSync(path.join(dataDir, DESKTOP_DATABASE_DIRNAME, 'PG_VERSION'));

        const restored = await launch();

        expect((await rowCounts(restored)).topics).toBe(4);
    });

    it('says so clearly and keeps the folder in place when there is no backup to restore', async () => {
        const database = await launch({ backup: false });
        await database.close();
        open.length = 0;
        corruptDatabase();

        await expect(openDesktopDatabase({ dataDir })).rejects.toThrow(/no backup/i);

        expect(fs.existsSync(path.join(dataDir, DESKTOP_DATABASE_DIRNAME, 'global', 'pg_control'))).toBe(true);
        expect(fs.existsSync(path.join(dataDir, DATA_DIR_LOCK_FILENAME))).toBe(false);
    });
});

const seed2 = async (database: DesktopDatabase) => {
    await database.db.execute(sql`insert into topics (user_id, name) values (1, 'after the backup')`);
};
