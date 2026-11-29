import { sql } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '@/libs/drizzleClient.lib';

const BASE_MIGRATION_ID = '000-desktop-base';

const DESKTOP_MIGRATIONS = [
    {
        id: '001-local-upload',
        statements: [sql`
            CREATE TABLE public.local_upload (
                file_id uuid PRIMARY KEY,
                owner_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
                relative_filename text NOT NULL UNIQUE,
                original_name text NOT NULL,
                mime_type text NOT NULL,
                size_bytes bigint NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        `],
    },
    {
        id: '002-desktop-embeddings',
        statements: [
            sql`
                CREATE TABLE public.desktop_embeddings (
                    embedding_id serial PRIMARY KEY,
                    topic_id integer NOT NULL REFERENCES public.topics(topic_id) ON DELETE CASCADE,
                    embedding real[] NOT NULL CHECK (
                        array_ndims(embedding) = 1 AND cardinality(embedding) = 384
                        AND array_position(embedding, NULL::real) IS NULL
                    ),
                    origin_content jsonb NOT NULL,
                    content_type varchar(50) NOT NULL,
                    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
                    chunk_index integer NOT NULL DEFAULT 0,
                    created_at timestamptz NOT NULL DEFAULT now()
                )
            `,
            sql`CREATE INDEX desktop_embeddings_topic_idx ON public.desktop_embeddings (topic_id)`,
        ],
    },
];

export const migrateDesktopSchema = async (): Promise<void> => {
    await db().transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
        await tx.execute(sql`SET LOCAL statement_timeout = '30s'`);
        await tx.execute(sql`SELECT pg_advisory_xact_lock(1146770805, 1)`);
        await tx.execute(sql`
            CREATE TABLE IF NOT EXISTS public.dozu_desktop_migration (
                migration_id text PRIMARY KEY,
                applied_at timestamptz NOT NULL DEFAULT now()
            )
        `);
        const ledger = await tx.execute<{ migration_id: string }>(sql`
            SELECT migration_id FROM public.dozu_desktop_migration
        `);
        const applied = new Set(ledger.rows.map(row => row.migration_id));
        if (!applied.has(BASE_MIGRATION_ID)) {
            if (applied.size > 0) throw new Error('Desktop base migration is missing from the ledger');
            const sqlFile = path.resolve(__dirname, '../../desktop-schema/000-base.sql');
            const baseSchema = await readFile(sqlFile, 'utf8');
            await tx.execute(sql.raw(baseSchema));
            await tx.execute(sql`
                INSERT INTO public.dozu_desktop_migration (migration_id) VALUES (${BASE_MIGRATION_ID})
            `);
        }
        for (const migration of DESKTOP_MIGRATIONS) {
            if (applied.has(migration.id)) continue;
            for (const statement of migration.statements) await tx.execute(statement);
            await tx.execute(sql`
                INSERT INTO public.dozu_desktop_migration (migration_id) VALUES (${migration.id})
            `);
        }
    });
};
