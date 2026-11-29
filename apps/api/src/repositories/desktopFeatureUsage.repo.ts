import { sql } from 'drizzle-orm';
import type { Transaction } from '@/libs/drizzleClient.lib';

export const recordDesktopTopicCreation = async (tx: Transaction, ownerId: number): Promise<void> => {
    await tx.execute(sql`
        INSERT INTO public.desktop_feature_usage AS usage (owner_id, feature, period_key, used_count)
        VALUES (${ownerId}, 'topic-create', 'lifetime', 1)
        ON CONFLICT (owner_id, feature, period_key) DO UPDATE SET used_count = usage.used_count + 1
    `);
};
