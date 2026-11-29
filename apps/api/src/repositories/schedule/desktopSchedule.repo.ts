import { sql } from 'drizzle-orm';
import { db } from '@/libs/drizzleClient.lib';
import { BadRequest } from '@/core/error';
import type { IItemScheduleGenerated } from '@/services/schedule/types/schedule.index';

export const saveDesktopScheduleDays = async (
    ownerId: number, days: Record<string, IItemScheduleGenerated[]>,
): Promise<void> => {
    const topicIds = [...new Set(Object.values(days).flatMap(slots => slots.map(slot => slot.topicId)))];

    await db().transaction(async tx => {
        // Serialize overlapping replacements by the same owner.
        await tx.execute(sql`SELECT user_id FROM public.users WHERE user_id = ${ownerId} FOR UPDATE`);
        if (topicIds.length) {
            const authorized = await tx.execute(sql`
                SELECT topic_id FROM public.topics
                WHERE user_id = ${ownerId} AND class_id IS NULL
                  AND topic_id IN (${sql.join(topicIds.map(id => sql`${id}`), sql`, `)})
                ORDER BY topic_id FOR SHARE
            `);
            if (authorized.rows.length !== topicIds.length) throw new BadRequest('Schedule includes an unavailable topic');
        }
        await tx.execute(sql`
            INSERT INTO public.desktop_schedule_day (owner_id, study_date, slots)
            SELECT ${ownerId}, day.key::date, day.value
            FROM jsonb_each(${JSON.stringify(days)}::jsonb) AS day(key, value)
            ON CONFLICT (owner_id, study_date) DO UPDATE SET slots = excluded.slots
        `);
    });
};

export const loadDesktopScheduleDays = async (ownerId: number, fromDate: string, toDate: string) => {
    const { rows } = await db().execute<{ day: string; slots: IItemScheduleGenerated[] }>(sql`
        SELECT to_char(saved.study_date, 'YYYY-MM-DD') AS day,
               coalesce(jsonb_agg(slot.value ORDER BY slot.position)
                 FILTER (WHERE topic.topic_id IS NOT NULL), '[]'::jsonb) AS slots
        FROM public.desktop_schedule_day AS saved
        LEFT JOIN LATERAL jsonb_array_elements(saved.slots) WITH ORDINALITY AS slot(value, position) ON true
        LEFT JOIN public.topics AS topic
          ON topic.topic_id = (slot.value->>'topicId')::integer AND topic.user_id = saved.owner_id
          AND topic.class_id IS NULL
        WHERE saved.owner_id = ${ownerId}
          AND saved.study_date BETWEEN ${fromDate}::date AND ${toDate}::date
        GROUP BY saved.study_date
    `);
    return Object.fromEntries(rows.map(({ day, slots }) => [day, slots]));
};
