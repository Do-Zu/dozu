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
    const database = await openDesktopDatabase({ dataDir, ...options });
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

    it('keeps only the newest N backups', async () => {
        const database = await launch({ backup: { keep: 2 } });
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
