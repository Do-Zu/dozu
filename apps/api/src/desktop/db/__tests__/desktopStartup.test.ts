import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

let dataDir: string;

beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-startup-'));
});

afterEach(() => {
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('Local Service database startup in desktop mode', () => {
    it('migrates the database and makes it the one every repository gets from drizzleClient', async () => {
        const { startDesktopDatabase, stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
        const drizzleClient = await import('@/libs/drizzleClient.lib');

        await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });

        // Both the db() accessor and the default export (imported at load time by many files).
        const viaAccessor = await drizzleClient.db().execute(sql`select count(*)::int as n from topics`);
        const viaDefault = await drizzleClient.default.execute(sql`select count(*)::int as n from topics`);
        expect(viaAccessor.rows).toEqual([{ n: 0 }]);
        expect(viaDefault.rows).toEqual([{ n: 0 }]);

        await stopDesktopDatabase();
    });

    it('keeps generation job status in the database it opened', async () => {
        const { startDesktopDatabase, stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
        const { generationJobStore } = await import('@/services/generative/v3/generationJobStore.provider');
        const drizzleClient = await import('@/libs/drizzleClient.lib');

        await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });
        await generationJobStore.create('0b9a1b52-5f0e-4a38-9d0e-0c2f6d7a1e11', 'FLASH_CARD');

        const rows = await drizzleClient.db().execute(sql`select state from generation_jobs`);
        expect(rows.rows).toEqual([{ state: 'queued' }]);

        await stopDesktopDatabase();
    });

    it('does nothing outside desktop mode (the Website keeps its own database)', async () => {
        const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');

        await startDesktopDatabase({});

        expect(fs.readdirSync(dataDir)).toEqual([]);
    });

    it('refuses to start without DOZU_DATA_DIR in desktop mode', async () => {
        const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');

        await expect(startDesktopDatabase({ DOZU_DESKTOP: '1' })).rejects.toThrow(/DOZU_DATA_DIR/);
    });
});
