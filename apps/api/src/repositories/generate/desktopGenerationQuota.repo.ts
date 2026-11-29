import { sql } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';

export const reserveDesktopGenerationRequest = async (
    apiKeyId: number, modelId: number, minuteLimit: number, dayLimit: number,
): Promise<boolean> => {
    const reservation = await db().execute(sql`
        INSERT INTO public.desktop_generation_quota AS quota
            (api_key_id, model_id, minute_bucket, minute_count, day_bucket, day_count)
        VALUES (${apiKeyId}, ${modelId}, floor(extract(epoch FROM statement_timestamp()) / 60), 1,
            floor(extract(epoch FROM statement_timestamp()) / 86400), 1)
        ON CONFLICT (api_key_id, model_id) DO UPDATE
        SET minute_bucket = excluded.minute_bucket,
            minute_count = CASE WHEN quota.minute_bucket = excluded.minute_bucket THEN quota.minute_count + 1 ELSE 1 END,
            day_bucket = excluded.day_bucket,
            day_count = CASE WHEN quota.day_bucket = excluded.day_bucket THEN quota.day_count + 1 ELSE 1 END
        WHERE (quota.minute_bucket < excluded.minute_bucket
               OR (quota.minute_bucket = excluded.minute_bucket AND quota.minute_count < ${minuteLimit}))
          AND (quota.day_bucket < excluded.day_bucket
               OR (quota.day_bucket = excluded.day_bucket AND quota.day_count < ${dayLimit}))
        RETURNING 1
    `);
    return reservation.rows.length === 1;
};
