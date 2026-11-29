import { sql } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';

export const reserveDesktopGenerationRequest = async (
    ownerId: number, apiKeyId: number, modelId: number, minuteLimit: number, dayLimit: number,
): Promise<boolean> => {
    const reservation = await db().execute(sql`
        WITH active_settings AS (
            SELECT owner.user_id, credential.id AS key_id, model.id AS model_id
            FROM public.desktop_owner AS owner
            JOIN public.provider_llm_api_keys AS credential ON credential.id = ${apiKeyId}
            JOIN public.llm_models AS model ON model.id = ${modelId} AND model.provider_id = credential.provider_id
            JOIN public.llm_providers AS provider ON provider.id = model.provider_id
            WHERE owner.singleton AND owner.user_id = ${ownerId} AND credential.status = 'active'
              AND credential.is_default AND model.is_default AND model.is_available
              AND provider.is_default AND provider.is_available
            FOR SHARE OF credential, model, provider
        ), reserved AS (
            INSERT INTO public.desktop_generation_quota AS quota
                (owner_id, api_key_id, model_id, minute_bucket, minute_count, day_bucket, day_count)
            SELECT user_id, key_id, model_id, floor(extract(epoch FROM statement_timestamp()) / 60), 1,
                floor(extract(epoch FROM statement_timestamp()) / 86400), 1
            FROM active_settings
            ON CONFLICT (owner_id, api_key_id, model_id) DO UPDATE
            SET minute_bucket = excluded.minute_bucket,
                minute_count = CASE WHEN quota.minute_bucket = excluded.minute_bucket THEN quota.minute_count + 1 ELSE 1 END,
                day_bucket = excluded.day_bucket,
                day_count = CASE WHEN quota.day_bucket = excluded.day_bucket THEN quota.day_count + 1 ELSE 1 END
            WHERE (quota.cooldown_until IS NULL OR quota.cooldown_until <= clock_timestamp())
              AND (quota.minute_bucket < excluded.minute_bucket
                   OR (quota.minute_bucket = excluded.minute_bucket AND quota.minute_count < ${minuteLimit}))
              AND (quota.day_bucket < excluded.day_bucket
                   OR (quota.day_bucket = excluded.day_bucket AND quota.day_count < ${dayLimit}))
            RETURNING day_bucket
        )
        INSERT INTO public.desktop_feature_usage AS usage (owner_id, feature, period_key, used_count)
        SELECT ${ownerId}, 'generation-request', 'utc-day:' || day_bucket, 1 FROM reserved
        ON CONFLICT (owner_id, feature, period_key) DO UPDATE SET used_count = usage.used_count + 1
        RETURNING 1
    `);
    return reservation.rows.length === 1;
};

export const getDesktopProviderCooldown = async (ownerId: number, apiKeyId: number, modelId: number) => {
    const { rows } = await db().execute<{ deadline: number }>(sql`
        SELECT ceil(extract(epoch FROM cooldown_until) * 1000)::double precision AS deadline
        FROM public.desktop_generation_quota
        WHERE owner_id = ${ownerId} AND api_key_id = ${apiKeyId} AND model_id = ${modelId}
          AND cooldown_until > clock_timestamp()
    `);
    return rows[0]?.deadline;
};

export const extendDesktopProviderCooldown = async (ownerId: number, apiKeyId: number, modelId: number, seconds: number) => {
    await db().execute(sql`
        UPDATE public.desktop_generation_quota
        SET cooldown_until = greatest(cooldown_until, clock_timestamp() + ${seconds}::integer * interval '1 second')
        WHERE owner_id = ${ownerId} AND api_key_id = ${apiKeyId} AND model_id = ${modelId}
    `);
};
