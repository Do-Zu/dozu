import { sql } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';

const LOCAL_UPLOAD_MIGRATION = '001-local-upload';

export const migrateDesktopUploads = async (): Promise<void> => {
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
        const applied = await tx.execute(sql`
            SELECT migration_id FROM public.dozu_desktop_migration
            WHERE migration_id = ${LOCAL_UPLOAD_MIGRATION}
        `);
        if (applied.rows.length > 0) return;

        await tx.execute(sql`
            CREATE TABLE public.local_upload (
                file_id uuid PRIMARY KEY,
                owner_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
                relative_filename text NOT NULL UNIQUE,
                original_name text NOT NULL,
                mime_type text NOT NULL,
                size_bytes bigint NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        `);
        await tx.execute(sql`
            INSERT INTO public.dozu_desktop_migration (migration_id) VALUES (${LOCAL_UPLOAD_MIGRATION})
        `);
    });
};
