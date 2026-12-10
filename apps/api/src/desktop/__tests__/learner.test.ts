import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDesktopDatabase, type DesktopDatabase } from '@/desktop/db/desktopDatabase';
import { drizzle } from 'drizzle-orm/pglite';
import { ensureLearner, LEARNER_ID, LearnerConflictError } from '@/desktop/learner';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;
const open: DesktopDatabase[] = [];

const launch = async (): Promise<DesktopDatabase> => {
    const database = await openDesktopDatabase({ dataDir, backup: false });
    open.push(database);
    return database;
};

const rows = async <T>(database: DesktopDatabase, query: string): Promise<T[]> =>
    (await database.client.query<T>(query)).rows;

beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-learner-'));
});

afterEach(async () => {
    while (open.length) await open.pop()!.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('the single local Learner', () => {
    it('is created on first launch with the fixed id', async () => {
        const database = await launch();
        expect(await rows(database, 'select user_id from users')).toEqual([]);

        await ensureLearner(database.db);

        expect(await rows(database, 'select user_id from users')).toEqual([{ user_id: LEARNER_ID }]);
    });

    it('can be created through any Drizzle database, as the Website needs on its Postgres connection', async () => {
        const database = await launch();

        await ensureLearner(drizzle(database.client)); // no desktop schema attached, as a plain connection string gives

        expect(await rows(database, 'select user_id from users')).toEqual([{ user_id: LEARNER_ID }]);
    });

    it('is not duplicated, and edits to it survive, on the next launch', async () => {
        const first = await launch();
        await ensureLearner(first.db);
        await first.client.query(`update users set full_name = 'Linh' where user_id = ${LEARNER_ID}`);
        await open.pop()!.close();

        const second = await launch();
        await ensureLearner(second.db);

        expect(await rows(second, 'select user_id, full_name from users')).toEqual([
            { user_id: LEARNER_ID, full_name: 'Linh' },
        ]);
    });

    it('leaves the id sequence past the Learner so a later insert cannot collide with it', async () => {
        const database = await launch();
        await ensureLearner(database.db);

        const inserted = await rows<{ user_id: number }>(
            database,
            `insert into users (username, email) values ('someone', 'someone@example.test') returning user_id`
        );

        expect(inserted[0].user_id).not.toBe(LEARNER_ID);
    });

    it('is a Learner no one can sign in as: no password, no verification step', async () => {
        const database = await launch();
        await ensureLearner(database.db);

        const [learner] = await rows<{ password_hash: string | null }>(database, 'select password_hash from users');
        expect(learner.password_hash).toBeNull();
    });
});

describe('a database that already holds other people (the Website on an old Postgres)', () => {
    const insertUser = (database: DesktopDatabase, id: number, username: string, email: string) =>
        database.client.query('insert into users (user_id, username, email) values ($1, $2, $3)', [id, username, email]);

    it('refuses to start when user_id 1 belongs to someone else, and leaves their row alone', async () => {
        const database = await launch();
        await insertUser(database, LEARNER_ID, 'minh', 'minh@example.test');

        await expect(ensureLearner(database.db)).rejects.toThrow(LearnerConflictError);

        expect(await rows(database, 'select user_id, username from users')).toEqual([
            { user_id: LEARNER_ID, username: 'minh' },
        ]);
    });

    it('names the user and the way out in the error', async () => {
        const database = await launch();
        await insertUser(database, LEARNER_ID, 'minh', 'minh@example.test');

        await expect(ensureLearner(database.db)).rejects.toThrow(/user_id 1 already belongs to "minh".*empty database/);
    });

    it('refuses to start when another user already has the Learner username, and adds no row', async () => {
        const database = await launch();
        await insertUser(database, 7, 'learner', 'someone@example.test');

        await expect(ensureLearner(database.db)).rejects.toThrow(LearnerConflictError);

        expect(await rows(database, 'select user_id from users')).toEqual([{ user_id: 7 }]);
    });

    it('refuses to start when another user already has the Learner email, and adds no row', async () => {
        const database = await launch();
        await insertUser(database, 7, 'someone', 'learner@dozu.local');

        await expect(ensureLearner(database.db)).rejects.toThrow(LearnerConflictError);

        expect(await rows(database, 'select user_id from users')).toEqual([{ user_id: 7 }]);
    });

    it('does not mistake a user_id 1 that has the Learner username but another email for the Learner', async () => {
        const database = await launch();
        await insertUser(database, LEARNER_ID, 'learner', 'minh@example.test');

        await expect(ensureLearner(database.db)).rejects.toThrow(LearnerConflictError);
    });

    it('still creates the Learner next to other people when nothing conflicts', async () => {
        const database = await launch();
        await insertUser(database, 7, 'someone', 'someone@example.test');

        await ensureLearner(database.db);

        expect(await rows(database, 'select user_id from users order by user_id')).toEqual([
            { user_id: LEARNER_ID },
            { user_id: 7 },
        ]);
    });
});

describe('Local Service startup', () => {
    it('creates the Learner before it reports the database ready', async () => {
        const { startDesktopDatabase, stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
        const { readiness } = await import('@/desktop/readiness');
        const drizzleClient = await import('@/libs/drizzleClient.lib');
        const { InMemoryJobQueue } = await import('@/libs/queue/inMemoryJobQueue');
        const { sql } = await import('drizzle-orm');

        // markDatabaseReady is the moment requests start being served; note whether the Learner is there by then.
        let learnerExistedWhenReady: boolean | undefined;
        const markReady = readiness.markDatabaseReady.bind(readiness);
        const spy = jest.spyOn(readiness, 'markDatabaseReady').mockImplementation(() => {
            learnerExistedWhenReady = undefined;
            drizzleClient
                .db()
                .execute(sql`select 1 from users where user_id = ${LEARNER_ID}`)
                .then(result => (learnerExistedWhenReady = result.rows.length === 1));
            markReady();
        });

        await startDesktopDatabase(
            { DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir },
            { createJobQueue: () => new InMemoryJobQueue() }
        );
        // The check above was issued before ready was marked; PGlite runs queries in order, so it is settled by now.
        const after = await drizzleClient.db().execute(sql`select user_id from users`);
        spy.mockRestore();

        expect(learnerExistedWhenReady).toBe(true);
        expect(after.rows).toEqual([{ user_id: LEARNER_ID }]);

        await stopDesktopDatabase();
    });
});
