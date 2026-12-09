import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDesktopDatabase, type DesktopDatabase } from '@/desktop/db/desktopDatabase';
import { DrizzleGenerationJobStore } from '../drizzleGenerationJobStore';

jest.setTimeout(120_000);

let dataDir: string;
let database: DesktopDatabase;
let store: DrizzleGenerationJobStore;
const JOB = '0b9a1b52-5f0e-4a38-9d0e-0c2f6d7a1e11';

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-việc-'));
    database = await openDesktopDatabase({ dataDir, backup: false });
    store = new DrizzleGenerationJobStore(database.db);
});

afterEach(async () => {
    await database.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('generation jobs stored in the desktop database', () => {
    it('keeps a job through queued, running and succeeded with its result', async () => {
        await store.create(JOB, 'FLASH_CARD');
        expect(await store.get(JOB)).toEqual({ jobId: JOB, type: 'FLASH_CARD', state: 'queued', attempts: 0 });

        await store.markRunning(JOB, 1);
        expect(await store.get(JOB)).toMatchObject({ state: 'running', attempts: 1 });

        await store.markSucceeded(JOB, [{ front: 'a', back: 'b' }]);
        expect(await store.get(JOB)).toMatchObject({ state: 'succeeded', result: [{ front: 'a', back: 'b' }] });
    });

    it('keeps the reason a job failed', async () => {
        await store.create(JOB, 'QUIZ');
        await store.markFailed(JOB, 'The Local Service stopped while this job was running');

        expect(await store.get(JOB)).toMatchObject({
            state: 'failed',
            error: 'The Local Service stopped while this job was running',
        });
    });

    it('is still there after the database is closed and opened again', async () => {
        await store.create(JOB, 'FLASH_CARD');
        await store.markSucceeded(JOB, { cards: [1] });
        await database.close();

        database = await openDesktopDatabase({ dataDir, backup: false });
        store = new DrizzleGenerationJobStore(database.db);

        expect(await store.get(JOB)).toMatchObject({ state: 'succeeded', result: { cards: [1] } });
    });

    it('returns undefined for a job it never saw', async () => {
        expect(await store.get(JOB)).toBeUndefined();
    });
});
