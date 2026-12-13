import { z } from 'zod';

const INT4_MAX = 2147483647;

// An instant with its offset: a bare local time would be read in the server's timezone.
const instant = z
    .string()
    .datetime({ offset: true })
    .transform(value => new Date(value));

const session = z
    .object({
        topicId: z.number().int().min(0).max(INT4_MAX),
        type: z.string().min(1).max(50),
        priority: z.number().finite().default(0),
        amountItem: z.number().int().min(0).max(INT4_MAX).default(1),
        startTime: instant,
        endTime: instant,
    })
    .refine(value => value.endTime > value.startTime, { message: 'endTime must be after startTime' });

/** The `updates` of a saved week. Titles and descriptions are not taken from the client: they are the topic's. */
export const scheduleUpdatesSchema = z.object({
    schedules: z.record(z.array(session)),
});
