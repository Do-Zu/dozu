/* eslint-disable no-undef */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDesktopDatabase, type DesktopDatabase } from '@/desktop/db/desktopDatabase';
import { setDesktopConnection } from '@/libs/drizzleClient.lib';
import { providerConnectionRepo as repo } from '../providerConnection.repo';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const UNKNOWN_ID = '00000000-0000-0000-0000-000000000000';

let dataDir: string;
let database: DesktopDatabase;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-providers-'));
    database = await openDesktopDatabase({ dataDir });
    setDesktopConnection(database.db);
});

afterEach(async () => {
    setDesktopConnection(null);
    await database.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const add = (label: string, extra: Partial<Parameters<typeof repo.insert>[0]> = {}) =>
    repo.insert({ kind: 'openai', label, baseUrl: null, authType: 'api-key', ...extra });

describe('providerConnectionRepo', () => {
    it('inserts a connection and lists them oldest first', async () => {
        const first = await add('First');
        const second = await add('Second', {
            kind: 'openai-compatible',
            baseUrl: 'http://localhost:11434/v1',
            authType: 'none',
        });

        expect(first).toMatchObject({ label: 'First', kind: 'openai', isDefault: false, selectedModel: null });
        expect(first.id).toEqual(expect.any(String));
        expect((await repo.list()).map(r => r.id)).toEqual([first.id, second.id]);
        expect(await repo.getById(second.id)).toMatchObject({ baseUrl: 'http://localhost:11434/v1', authType: 'none' });
        expect(await repo.getById(UNKNOWN_ID)).toBeUndefined();
    });

    it('updates the editable fields, keeps the others and moves updated_at', async () => {
        const row = await add('Old');

        const updated = await repo.update(row.id, { label: 'New', selectedModel: 'gpt-x' });

        expect(updated).toMatchObject({ label: 'New', selectedModel: 'gpt-x', kind: 'openai', authType: 'api-key' });
        expect(updated!.updatedAt.getTime()).toBeGreaterThanOrEqual(row.updatedAt.getTime());
        expect(await repo.update(UNKNOWN_ID, { label: 'x' })).toBeUndefined();
    });

    it('moves the default: the old one is cleared, the new one gets its model', async () => {
        const a = await add('A', { isDefault: true });
        const b = await add('B');
        expect((await repo.getDefault())!.id).toBe(a.id);

        const chosen = await repo.setDefault(b.id, 'model-b');

        expect(chosen).toMatchObject({ id: b.id, isDefault: true, selectedModel: 'model-b' });
        expect((await repo.getDefault())!.id).toBe(b.id);
        expect((await repo.list()).filter(r => r.isDefault)).toHaveLength(1);
        expect(await repo.getById(a.id)).toMatchObject({ isDefault: false });
    });

    it('keeps the model when setDefault is given none, and keeps the default when the id is unknown', async () => {
        const a = await add('A', { isDefault: true, selectedModel: 'keep-me' });

        expect(await repo.setDefault(UNKNOWN_ID)).toBeUndefined();
        expect((await repo.getDefault())!.id).toBe(a.id);
        expect(await repo.setDefault(a.id)).toMatchObject({ isDefault: true, selectedModel: 'keep-me' });
    });

    it('removes a connection and reports whether there was one', async () => {
        const a = await add('A');

        expect(await repo.remove(a.id)).toBe(true);
        expect(await repo.remove(a.id)).toBe(false);
        expect(await repo.list()).toEqual([]);
    });

    it('promotes the oldest remaining connection when the default was removed', async () => {
        const a = await add('A', { isDefault: true });
        const b = await add('B');
        await add('C');
        await repo.remove(a.id);
        expect(await repo.getDefault()).toBeUndefined();

        const promoted = await repo.promoteNextDefault();

        expect(promoted).toMatchObject({ id: b.id, isDefault: true });
        expect((await repo.getDefault())!.id).toBe(b.id);
    });

    it('promotes nothing when there is no connection, and keeps the default when there is one', async () => {
        expect(await repo.promoteNextDefault()).toBeUndefined();
        const a = await add('A', { isDefault: true });
        await add('B');

        expect((await repo.promoteNextDefault())!.id).toBe(a.id);
    });
});
