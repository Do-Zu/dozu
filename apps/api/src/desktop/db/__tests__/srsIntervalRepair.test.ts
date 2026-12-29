import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDesktopDatabase, DESKTOP_MIGRATIONS_FOLDER, type DesktopDatabase } from '@/desktop/db/desktopDatabase';

jest.setTimeout(120_000);

let dataDir: string;
let database: DesktopDatabase | null = null;

const rows = async <T>(query: string): Promise<T[]> => (await database!.client.query<T>(query)).rows;

// fs.cpSync silently fails on Node 22 for Windows with a non-ASCII path, so copy by hand.
const copyFolder = (from: string, to: string) => {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const source = path.join(from, entry.name);
        const target = path.join(to, entry.name);
        if (entry.isDirectory()) copyFolder(source, target);
        else fs.writeFileSync(target, fs.readFileSync(source));
    }
};

/** A database as it was before the repair (stopped at migration 0007), filled by `seed`, then upgraded. */
const upgradeFrom0007 = async (seed: string) => {
    const folder = path.join(dataDir, 'migrations-0007');
    copyFolder(DESKTOP_MIGRATIONS_FOLDER, folder);
    const journalPath = path.join(folder, 'meta', '_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
    journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx <= 7);
    fs.writeFileSync(journalPath, JSON.stringify(journal));

    database = await openDesktopDatabase({ dataDir, migrationsFolder: folder });
    await database.client.exec(`
        insert into users (email, username, password_hash) values ('learner@local', 'learner', 'x');
        insert into topics (user_id, name) values (1, 'Spanish'), (1, 'French');
        ${seed}
    `);
    await database.close();
    database = await openDesktopDatabase({ dataDir });
};

beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-srs-'));
});

afterEach(async () => {
    await database?.close();
    database = null;
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('upgrading a database with the old maximum interval', () => {
    it('moves settings still on 100 years to 1 year and leaves a chosen maximum alone', async () => {
        await upgradeFrom0007(`
            insert into anki_settings (user_id, name, is_default) values (1, 'Default', true);
            insert into anki_settings (user_id, name, maximum_interval) values (1, 'Chosen', 1000);
            insert into anki_settings (user_id, name, minimum_interval) values (1, 'Long minimum', 500);
        `);

        expect(await rows(`select name, maximum_interval from anki_settings order by anki_setting_id`)).toEqual([
            { name: 'Default', maximum_interval: 365 },
            { name: 'Chosen', maximum_interval: 1000 },
            // 365 would be below its minimum interval, which the table forbids.
            { name: 'Long minimum', maximum_interval: 36500 },
        ]);
        await database!.client.exec(`insert into anki_settings (user_id, name) values (1, 'New')`);
        expect(await rows(`select maximum_interval from anki_settings where name = 'New'`)).toEqual([
            { maximum_interval: 365 },
        ]);
    });
});
