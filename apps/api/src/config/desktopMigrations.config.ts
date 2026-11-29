import { sql } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';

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
        for (const migration of DESKTOP_MIGRATIONS) {
            const applied = await tx.execute(sql`
                SELECT migration_id FROM public.dozu_desktop_migration
                WHERE migration_id = ${migration.id}
            `);
            if (applied.rows.length > 0) continue;
            for (const statement of migration.statements) await tx.execute(statement);
            await tx.execute(sql`
                INSERT INTO public.dozu_desktop_migration (migration_id) VALUES (${migration.id})
            `);
        }
    });
};
