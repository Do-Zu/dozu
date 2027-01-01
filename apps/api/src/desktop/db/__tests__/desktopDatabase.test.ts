import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import {
    openDesktopDatabase,
    DesktopDatabaseMigrationError,
    DESKTOP_MIGRATIONS_FOLDER,
    type DesktopDatabase,
} from '@/desktop/db/desktopDatabase';

jest.setTimeout(120_000);

// A non-ASCII path on purpose: the Learner's profile folder may contain one (ADR 0008).
let dataDir: string;
const open: DesktopDatabase[] = [];

const launch = async (folder?: string): Promise<DesktopDatabase> => {
    const database = await openDesktopDatabase({
        dataDir,
        ...(folder ? { migrationsFolder: folder } : {}),
    });
    open.push(database);
    return database;
};

const closeAll = async () => {
    while (open.length) await open.pop()!.close();
};

const rows = async <T>(database: DesktopDatabase, query: string): Promise<T[]> =>
    (await database.client.query<T>(query)).rows;

beforeEach(() => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-dữ liệu-'));
});

afterEach(async () => {
    await closeAll();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('opening the desktop database', () => {
    it('creates and migrates the database inside DOZU_DATA_DIR on first launch', async () => {
        expect(fs.readdirSync(dataDir)).toEqual([]);

        const database = await launch();

        expect(fs.readdirSync(dataDir).length).toBeGreaterThan(0);
        const tables = await rows<{ table_name: string }>(
            database,
            `select table_name from information_schema.tables where table_schema = 'public'`
        );
        const names = tables.map(t => t.table_name);
        expect(names).toEqual(expect.arrayContaining(['users', 'topics', 'flashcards', 'embeddings', 'anki_settings']));
    });

    it('has no tables for classes, plans, subscriptions, payments or accounts', async () => {
        const database = await launch();
        const names = (
            await rows<{ table_name: string }>(
                database,
                `select table_name from information_schema.tables where table_schema = 'public'`
            )
        ).map(t => t.table_name);

        const dead = [
            'classes', 'class_enrollments', 'class_feeds', 'class_invites', 'class_topic_comments',
            'assignments', 'class_quizzes', 'learning_materials', 'attachment', 'comments',
            'teacher_requests', 'plans', 'features', 'plan_features', 'user_subscriptions',
            'user_feature_usage', 'transactions', 'feedback', 'demo', 'class_streaks',
            'auth_accounts', 'change_password_requests', 'email_verification_codes',
            'roles', 'permissions', 'role_permissions', 'user_roles',
            'llm_providers', 'llm_models', 'provider_llm_api_keys', 'llm_api_key_model',
        ];
        expect(names.filter(n => dead.includes(n))).toEqual([]);
    });

    it('keeps no column that points at a dropped table (topics.class_id and friends)', async () => {
        const database = await launch();

        const classColumns = await rows<{ table_name: string; column_name: string }>(
            database,
            `select table_name, column_name from information_schema.columns
             where table_schema = 'public' and column_name = 'class_id'`
        );
        expect(classColumns).toEqual([]);

        const danglingTargets = await rows<{ target: string }>(
            database,
            `select distinct confrelid::regclass::text as target from pg_constraint where contype = 'f'`
        );
        expect(danglingTargets.map(r => r.target)).not.toContain('classes');
    });

    it('declares unique_setting_user as a unique constraint that the composite foreign key can reference', async () => {
        const database = await launch();

        const constraint = await rows<{ contype: string }>(
            database,
            `select contype from pg_constraint where conname = 'unique_setting_user'`
        );
        expect(constraint).toEqual([{ contype: 'u' }]);

        const fk = await rows<{ target: string }>(
            database,
            `select confrelid::regclass::text as target from pg_constraint
             where contype = 'f' and conrelid = 'user_topic_settings'::regclass
               and array_length(conkey, 1) = 2`
        );
        expect(fk).toEqual([{ target: 'anki_settings' }]);
    });

    it('stores a vector(384) embedding with the model that made it and searches it by distance', async () => {
        const database = await launch();
        const { db } = database;

        await db.execute(sql`insert into users (email, username, password_hash) values ('learner@local', 'learner', 'x')`);
        const [{ user_id }] = await rows<{ user_id: number }>(database, `select user_id from users limit 1`);
        await db.execute(sql`insert into topics (user_id, name) values (${user_id}, 'Vector topic')`);
        const [{ topic_id }] = await rows<{ topic_id: number }>(database, `select topic_id from topics limit 1`);

        const unit = (i: number) => `[${Array.from({ length: 384 }, (_, k) => (k === i ? 1 : 0)).join(',')}]`;
        for (const [i, model] of [[0, 'minilm-l12-v2'], [1, 'minilm-l12-v2']] as const) {
            await db.execute(sql`
                insert into embeddings (topic_id, embedding, embedding_model, embedded_text, origin_content, content_type)
                values (${topic_id}, ${unit(i)}::vector, ${model}, 'c', '{"type":"text","content":"c"}'::jsonb, 'document')`);
        }

        const nearest = await rows<{ chunk: number; model: string }>(
            database,
            `select embedding_id as chunk, embedding_model as model from embeddings
             where topic_id = ${topic_id} order by embedding <=> '${unit(1)}'::vector limit 1`
        );
        expect(nearest).toEqual([{ chunk: 2, model: 'minilm-l12-v2' }]);
    });

    it('has a provider_connections table that can never hold a secret (ADR 0010)', async () => {
        const database = await launch();

        const columns = await rows<{ column_name: string }>(
            database,
            `select column_name from information_schema.columns
             where table_schema = 'public' and table_name = 'provider_connections'`
        );
        const names = columns.map(c => c.column_name);

        expect(names).toEqual(
            expect.arrayContaining(['id', 'kind', 'label', 'base_url', 'auth_type', 'selected_model', 'is_default'])
        );
        expect(names.filter(name => /key|secret|token|password|hint/i.test(name))).toEqual([]);
    });

    it('allows at most one default provider connection', async () => {
        const database = await launch();
        await database.db.execute(
            sql`insert into provider_connections (kind, label, is_default) values ('openai', 'A', true), ('openai', 'B', false)`
        );

        await expect(
            database.db.execute(sql`insert into provider_connections (kind, label, is_default) values ('anthropic', 'C', true)`)
        ).rejects.toThrow();
        await database.db.execute(
            sql`insert into provider_connections (kind, label, is_default) values ('anthropic', 'D', false)`
        );
        expect(await rows(database, `select count(*)::int as n from provider_connections`)).toEqual([{ n: 3 }]);
    });

    it('keeps the Learner\'s data and does not re-apply migrations on later launches', async () => {
        const first = await launch();
        await first.db.execute(
            sql`insert into users (email, username, password_hash) values ('learner@local', 'learner', 'x')`
        );
        const appliedBefore = await rows<{ n: number }>(
            first,
            `select count(*)::int as n from drizzle.__drizzle_migrations`
        );
        await closeAll();

        const second = await launch();

        const users = await rows<{ n: number }>(second, `select count(*)::int as n from users`);
        const appliedAfter = await rows<{ n: number }>(
            second,
            `select count(*)::int as n from drizzle.__drizzle_migrations`
        );
        expect(users).toEqual([{ n: 1 }]);
        expect(appliedAfter).toEqual(appliedBefore);
    });
});

// fs.cpSync silently fails on Node 22 for Windows with a non-ASCII path (see FINDINGS.md), so copy by hand.
const copyFolder = (from: string, to: string) => {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
        const source = path.join(from, entry.name);
        const target = path.join(to, entry.name);
        if (entry.isDirectory()) copyFolder(source, target);
        else fs.writeFileSync(target, fs.readFileSync(source));
    }
};

describe('a migration that fails', () => {
    const withBrokenMigration = (): string => {
        const folder = path.join(dataDir, '..', `dozu-migrations-${path.basename(dataDir)}`);
        copyFolder(DESKTOP_MIGRATIONS_FOLDER, folder);
        const journalPath = path.join(folder, 'meta', '_journal.json');
        const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
        const last = journal.entries[journal.entries.length - 1];
        journal.entries.push({ ...last, idx: last.idx + 1, tag: '9999_broken', when: last.when + 1000 });
        fs.writeFileSync(journalPath, JSON.stringify(journal));
        // The first statement succeeds, the second fails: neither may stay behind.
        fs.writeFileSync(
            path.join(folder, '9999_broken.sql'),
            `create table half_applied (id int);--> statement-breakpoint\nalter table no_such_table add column x int;`
        );
        return folder;
    };

    it('leaves the previous data intact, throws a readable error, and the next good launch works', async () => {
        const first = await launch();
        await first.db.execute(
            sql`insert into users (email, username, password_hash) values ('learner@local', 'learner', 'x')`
        );
        await closeAll();

        const broken = withBrokenMigration();
        try {
            const failure = launch(broken);
            await expect(failure).rejects.toBeInstanceOf(DesktopDatabaseMigrationError);
            await expect(failure).rejects.toThrow(/9999_broken|no_such_table/);
        } finally {
            fs.rmSync(broken, { recursive: true, force: true });
        }

        const recovered = await launch();
        expect(await rows(recovered, `select count(*)::int as n from users`)).toEqual([{ n: 1 }]);
        expect(
            await rows(recovered, `select to_regclass('public.half_applied')::text as t`)
        ).toEqual([{ t: null }]);
    });
});

describe('upgrading a database that kept the schedule of deleted flashcards and questions', () => {
    const upTo0007 = (): string => {
        const folder = path.join(dataDir, '..', `dozu-migrations-0007-${path.basename(dataDir)}`);
        copyFolder(DESKTOP_MIGRATIONS_FOLDER, folder);
        const journalPath = path.join(folder, 'meta', '_journal.json');
        const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
        journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx <= 7);
        fs.writeFileSync(journalPath, JSON.stringify(journal));
        return folder;
    };

    it('removes the orphan rows and keeps the rows of what still exists (#200)', async () => {
        const old = upTo0007();
        try {
            const before = await launch(old);
            // One card (id 1) and one question (id 1). Rows for id 2 of each type have nothing left to schedule.
            await before.client.exec(`
                insert into users (email, username, password_hash) values ('learner@local', 'learner', 'x');
                insert into topics (user_id, name) values (1, 'Spanish');
                insert into flashcards (topic_id, front, back) values (1, 'hola', 'hello');
                insert into questions (topic_id, question_text) values (1, 'hola?');
                insert into item_spaced_repetition_tracking (item_id, user_id, topic_id, type)
                values (1, 1, 1, 'flashcard'), (2, 1, 1, 'flashcard'), (1, 1, 1, 'question'), (2, 1, 1, 'question');
            `);
            await closeAll();
        } finally {
            fs.rmSync(old, { recursive: true, force: true });
        }

        const upgraded = await launch();

        expect(
            await rows(
                upgraded,
                `select type, item_id from item_spaced_repetition_tracking order by type, item_id`
            )
        ).toEqual([
            { type: 'flashcard', item_id: 1 },
            { type: 'question', item_id: 1 },
        ]);
    });
});

describe('upgrading a database that was stopped at migration 0005', () => {
    const upTo0005 = (): string => {
        const folder = path.join(dataDir, '..', `dozu-migrations-0005-${path.basename(dataDir)}`);
        copyFolder(DESKTOP_MIGRATIONS_FOLDER, folder);
        const journalPath = path.join(folder, 'meta', '_journal.json');
        const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
        journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx <= 5);
        fs.writeFileSync(journalPath, JSON.stringify(journal));
        return folder;
    };

    it('marks every quiz result taken before as finished, at the time it was reviewed', async () => {
        const old = upTo0005();
        try {
            const before = await launch(old);
            await before.client.exec(`
                insert into users (email, username, password_hash) values ('learner@local', 'learner', 'x');
                insert into topics (user_id, name) values (1, 'Spanish');
                insert into quizzes (topic_id, name) values (1, 'Old quiz');
                insert into quiz_result (quiz_id, user_id, correct_answers_count, questions_count, time_reviewed)
                values (1, 1, 3, 4, '2026-01-02T03:04:05Z'), (1, 1, 1, 4, null);
            `);
            await closeAll();
        } finally {
            fs.rmSync(old, { recursive: true, force: true });
        }

        const upgraded = await launch();

        expect(
            await rows(
                upgraded,
                `select finished_at = timestamptz '2026-01-02T03:04:05Z' as at_review, finished_at is not null as finished
                 from quiz_result order by quiz_result_id`
            )
        ).toEqual([
            { at_review: true, finished: true },
            { at_review: false, finished: true },
        ]);
        expect(await rows(upgraded, `select type, client_key from quizzes`)).toEqual([{ type: null, client_key: null }]);
    });
});
