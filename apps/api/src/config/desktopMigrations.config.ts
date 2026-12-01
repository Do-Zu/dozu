import { asc, eq, sql } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '@/libs/drizzleClient.lib';
import { providerLlmApiKeysTable } from '@/models/llmIntegrate.model';
import { initializeDesktopProviderStorage, openDesktopProviderKey, sealDesktopProviderKey } from './desktopProviderStorage.config';

const BASE_MIGRATION_ID = '000-desktop-base';
const PROVIDER_KEY_MIGRATION_ID = '009-desktop-provider-key-storage';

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
    {
        id: '003-desktop-owner',
        statements: [
            sql`
                CREATE TABLE public.desktop_owner (
                    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
                    user_id integer NOT NULL UNIQUE REFERENCES public.users(user_id) ON DELETE RESTRICT
                )
            `,
            sql`
                DO $owner$
                DECLARE
                    owner_id integer;
                    admin_id integer;
                    admin_count integer;
                BEGIN
                    LOCK TABLE public.users, public.roles IN SHARE ROW EXCLUSIVE MODE;
                    IF EXISTS (SELECT 1 FROM public.users) THEN
                        RAISE EXCEPTION 'Desktop owner bootstrap requires an empty users table';
                    END IF;

                    SELECT count(*), max(role_id) INTO admin_count, admin_id
                    FROM public.roles WHERE name = 'admin';
                    IF admin_count > 1 THEN
                        RAISE EXCEPTION 'Multiple admin roles prevent desktop owner setup';
                    ELSIF admin_count = 0 THEN
                        INSERT INTO public.roles (name, description)
                        VALUES ('admin', 'Local workspace owner')
                        RETURNING role_id INTO admin_id;
                    END IF;

                    INSERT INTO public.users (
                        username, email, display_name, avatar_url, role, is_public,
                        is_verified, is_new_user, has_completed_onboarding, notification_settings
                    )
                    VALUES (
                        'local-owner', 'owner@dozu.invalid', 'Local Owner', '', 'admin', false,
                        true, false, true,
                        '{"dailyReminders":true,"weeklyReports":true,"achievementNotifications":true,"emailNotifications":false,"pushNotifications":true}'::jsonb
                    )
                    RETURNING user_id INTO owner_id;

                    INSERT INTO public.user_roles (user_id, role_id) VALUES (owner_id, admin_id);
                    INSERT INTO public.desktop_owner (user_id) VALUES (owner_id);
                END;
                $owner$
            `,
        ],
    },
    {
        id: '004-desktop-generation-quota',
        statements: [sql`
            CREATE TABLE public.desktop_generation_quota (
                api_key_id integer NOT NULL REFERENCES public.provider_llm_api_keys(id) ON DELETE CASCADE,
                model_id integer NOT NULL REFERENCES public.llm_models(id) ON DELETE CASCADE,
                minute_bucket bigint NOT NULL,
                minute_count integer NOT NULL,
                day_bucket bigint NOT NULL,
                day_count integer NOT NULL,
                PRIMARY KEY (api_key_id, model_id)
            )
        `],
    },
    {
        id: '005-desktop-schedule-days',
        statements: [sql`
            CREATE TABLE public.desktop_schedule_day (
                owner_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
                study_date date NOT NULL,
                slots jsonb NOT NULL CHECK (jsonb_typeof(slots) = 'array'),
                PRIMARY KEY (owner_id, study_date)
            )
        `],
    },
    {
        id: '006-desktop-feature-usage',
        statements: [
            sql`CREATE TABLE public.desktop_feature_usage (
                owner_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
                feature text NOT NULL,
                period_key text NOT NULL,
                used_count bigint NOT NULL CHECK (used_count >= 0),
                PRIMARY KEY (owner_id, feature, period_key)
            )`,
            sql`ALTER TABLE public.desktop_generation_quota ADD COLUMN owner_id integer
                REFERENCES public.users(user_id) ON DELETE CASCADE`,
            sql`UPDATE public.desktop_generation_quota SET owner_id = (
                SELECT user_id FROM public.desktop_owner WHERE singleton
            )`,
            sql`ALTER TABLE public.desktop_generation_quota
                ALTER COLUMN owner_id SET NOT NULL,
                DROP CONSTRAINT desktop_generation_quota_pkey,
                ADD PRIMARY KEY (owner_id, api_key_id, model_id)`,
            sql`INSERT INTO public.desktop_feature_usage (owner_id, feature, period_key, used_count)
                SELECT user_id, 'topic-create', 'lifetime', count(*)
                FROM public.topics WHERE class_id IS NULL GROUP BY user_id`,
            sql`INSERT INTO public.desktop_feature_usage (owner_id, feature, period_key, used_count)
                SELECT owner_id, 'generation-request', 'utc-day:' || day_bucket, sum(day_count)
                FROM public.desktop_generation_quota GROUP BY owner_id, day_bucket`,
        ],
    },
    {
        id: '007-desktop-provider-cooldown',
        statements: [sql`ALTER TABLE public.desktop_generation_quota ADD COLUMN cooldown_until timestamptz`],
    },
    {
        id: '008-desktop-notifications',
        statements: [
            sql`CREATE TABLE public.desktop_notification (
                notification_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                owner_id integer NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
                type text NOT NULL CHECK (type IN ('achievement','reminder','progress','system')),
                title text NOT NULL,
                message text NOT NULL,
                data jsonb,
                created_at timestamptz NOT NULL,
                is_read boolean NOT NULL
            )`,
            sql`CREATE INDEX desktop_notification_owner_idx ON public.desktop_notification (owner_id, notification_id)`,
        ],
    },
];

export const migrateDesktopSchema = async (): Promise<void> => {
    initializeDesktopProviderStorage();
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
        if (!applied.has(PROVIDER_KEY_MIGRATION_ID)) {
            await tx.execute(sql`LOCK TABLE public.provider_llm_api_keys IN ACCESS EXCLUSIVE MODE`);
            const saved = await tx.select({ keyId: providerLlmApiKeysTable.keyId, keyValue: providerLlmApiKeysTable.keyValue })
                .from(providerLlmApiKeysTable);
            for (const key of saved) {
                await tx.update(providerLlmApiKeysTable).set({ keyValue: sealDesktopProviderKey(key.keyValue) })
                    .where(eq(providerLlmApiKeysTable.keyId, key.keyId));
            }
            await tx.execute(sql`ALTER TABLE public.provider_llm_api_keys ADD CONSTRAINT desktop_provider_key_envelope
                CHECK (key_value ~ '^dozu:v1:[A-Za-z0-9_-]{38,}$')`);
            await tx.execute(sql`
                INSERT INTO public.dozu_desktop_migration (migration_id) VALUES (${PROVIDER_KEY_MIGRATION_ID})
            `);
        }
        const [storedKey] = await tx.select({ keyValue: providerLlmApiKeysTable.keyValue })
            .from(providerLlmApiKeysTable).orderBy(asc(providerLlmApiKeysTable.keyId)).limit(1);
        if (storedKey) openDesktopProviderKey(storedKey.keyValue);
        const ownerState = await tx.execute<{ user_id: number }>(sql`
            SELECT owner.user_id
            FROM public.desktop_owner AS owner
            INNER JOIN public.users AS users ON users.user_id = owner.user_id
            WHERE owner.singleton AND users.is_active IS TRUE AND users.role = 'admin'
                AND NOT EXISTS (SELECT 1 FROM public.users AS other WHERE other.user_id <> owner.user_id)
                AND EXISTS (
                    SELECT 1 FROM public.user_roles AS assigned
                    INNER JOIN public.roles AS roles ON roles.role_id = assigned.role_id
                    WHERE assigned.user_id = owner.user_id AND roles.name = 'admin'
                )
        `);
        if (ownerState.rows.length !== 1) throw new Error('Invalid desktop owner state');
    });
};
