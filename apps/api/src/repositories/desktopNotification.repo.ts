import { sql } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';
import type { RealtimeNotification } from '@/services/notification/notification.service';

const NOTIFICATIONS_PER_BATCH = 50;

export const saveDesktopNotification = (notification: RealtimeNotification) => db().transaction(async tx => {
    // Lock before assigning the stream ID so a later ID cannot commit first.
    const owner = await tx.execute(sql`
        SELECT user_id FROM public.desktop_owner WHERE singleton AND user_id = ${notification.userId} FOR UPDATE
    `);
    if (!owner.rows.length) return false;
    await tx.execute(sql`
        INSERT INTO public.desktop_notification (owner_id, type, title, message, data, created_at, is_read)
        VALUES (${notification.userId}, ${notification.type}, ${notification.title}, ${notification.message},
            ${JSON.stringify(notification.data ?? null)}::jsonb, ${notification.timestamp.toISOString()}::timestamptz,
            ${notification.read})
    `);
    return true;
});

type DesktopNotificationRecord = Omit<RealtimeNotification, 'timestamp'> & {
    id: string;
    timestamp: string;
};

export const isDesktopNotificationId = (value: string) => /^\d{1,19}$/.test(value)
    && BigInt(value) <= 9223372036854775807n;

export const listDesktopNotifications = async (ownerId: number, after?: string) => {
    const { rows } = await db().execute<DesktopNotificationRecord>(sql`
        SELECT notification_id::text AS id, owner_id AS "userId", type, title, message,
               data, created_at AS timestamp, is_read AS read
        FROM public.desktop_notification WHERE owner_id = ${ownerId}
        ${after === undefined
            ? sql`ORDER BY notification_id DESC`
            : sql`AND notification_id > ${after}::bigint ORDER BY notification_id ASC`}
        LIMIT ${NOTIFICATIONS_PER_BATCH}
    `);
    return rows;
};

export const markDesktopNotificationRead = async (ownerId: number, id: string) => {
    if (!isDesktopNotificationId(id)) return false;
    const { rows } = await db().execute(sql`
        UPDATE public.desktop_notification SET is_read = true
        WHERE owner_id = ${ownerId} AND notification_id = ${id}::bigint RETURNING 1
    `);
    return rows.length !== 0;
};

export const clearDesktopNotifications = async (ownerId: number) => {
    await db().execute(sql`DELETE FROM public.desktop_notification WHERE owner_id = ${ownerId}`);
};
