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

describe('repairing cards that were already pushed out', () => {
    const lastReviewed = '2026-01-10T00:00:00Z';
    // item_id, topic, type, ease, interval, status, next_review
    const card = (id: number, topic: number, type: string, ease: string, interval: number, status: string, next: string) =>
        `(${id}, 1, ${topic}, '${type}', ${ease}, ${interval}, '${status}', '${lastReviewed}', '${next}')`;

    it('caps the ease and brings the review inside the maximum of the settings the card follows', async () => {
        await upgradeFrom0007(`
            insert into anki_settings (user_id, name, is_default) values (1, 'Default', true);
            insert into anki_settings (user_id, name, maximum_interval) values (1, 'Chosen', 1000);
            insert into user_topic_settings (user_id, topic_id, setting_id) values (1, 2, 2);
            insert into item_spaced_repetition_tracking
                (item_id, user_id, topic_id, type, easiness_factor, review_interval, status, last_reviewed, next_review)
            values
                ${[
                    card(1, 1, 'flashcard', '8.82', 35550, 'review', '2123-05-12T00:00:00Z'),
                    card(2, 2, 'flashcard', '9.90', 35000, 'review', '2121-11-07T00:00:00Z'),
                    card(3, 1, 'flashcard', '2.50', 10, 'review', '2026-01-20T00:00:00Z'),
                    card(4, 1, 'flashcard', '6.00', 36500, 'relearning', '2026-01-10T00:10:00Z'),
                    card(5, 1, 'question', '5.50', 900, 'review', '2028-06-28T00:00:00Z'),
                ].join(',')};
        `);

        const repaired = await rows(`
            select item_id, easiness_factor as ease, review_interval as days, next_review
            from item_spaced_repetition_tracking order by item_id
        `);

        expect(repaired).toEqual([
            // Follows the default settings: 365 days after the last review.
            { item_id: 1, ease: '5.00', days: 365, next_review: new Date('2027-01-10T00:00:00Z') },
            // Its lesson uses settings with a 1000 day maximum.
            { item_id: 2, ease: '5.00', days: 1000, next_review: new Date('2028-10-06T00:00:00Z') },
            { item_id: 3, ease: '2.50', days: 10, next_review: new Date('2026-01-20T00:00:00Z') },
            // Waiting on a relearning step of minutes: only its numbers change.
            { item_id: 4, ease: '5.00', days: 365, next_review: new Date('2026-01-10T00:10:00Z') },
            // Quiz questions are scheduled by another algorithm and are not touched.
            { item_id: 5, ease: '5.50', days: 900, next_review: new Date('2028-06-28T00:00:00Z') },
        ]);
    });
});
