/* eslint-disable no-undef */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { fromZonedTime } from 'date-fns-tz';
import { LEARNER_ID } from '@/desktop/learner';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

/**
 * An edited schedule is kept in the database: it is still there after the Local Service closes the database and opens
 * it again from the same folder, with nothing held in memory.
 */
jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

// The Desktop App's web client and Local Service run on one machine, so in one timezone.
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const WEEK = { fromDate: '2027-03-01', toDate: '2027-03-07' }; // Monday to Sunday

let dataDir: string;

const open = async () => {
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });
};

const close = async () => {
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
};

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-schedule-'));
    await open();
});

afterEach(async () => {
    await close();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const database = async () => (await import('@/libs/drizzleClient.lib')).db();

/** A service with an empty memo, as in a freshly started process. */
const newService = async () => {
    const { ScheduleService } = await import('@/services/schedule/schedule.service');
    const { MemoryCache } = await import('@/libs/cache/memoryCache');
    return new ScheduleService(new MemoryCache({ maxEntries: 10 }));
};

type Service = Awaited<ReturnType<typeof newService>>;

const createTopic = async (name: string): Promise<number> => {
    const result = await (await database()).execute(
        sql`insert into topics (user_id, name) values (${LEARNER_ID}, ${name}) returning topic_id`
    );
    return (result.rows[0] as { topic_id: number }).topic_id;
};

const dueForReview = async (topicId: number, itemId: number, day: string) => {
    const at = fromZonedTime(`${day}T12:00:00`, timezone).toISOString();
    await (await database()).execute(sql`
        insert into item_spaced_repetition_tracking (item_id, user_id, topic_id, type, next_review)
        values (${itemId}, ${LEARNER_ID}, ${topicId}, 'flashcard', ${at})`);
};

const read = async (service: Service, week = WEEK, zone = timezone) => {
    const { schedules } = await service.generateRecommendSchedule({ userId: LEARNER_ID, ...week, timezone: zone });
    return Object.values(schedules)
        .flat()
        .map(({ topicId, title, type, startTime, endTime, amountItem }) => ({
            topicId,
            title,
            type,
            startTime,
            endTime,
            amountItem,
        }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
};

/**
 * Saves a week the way the web client's Save button sends it: the week as Monday and Sunday midnight instants, every
 * session of the week with its start and end as instants (a JSON round trip of the client's Date objects).
 */
const save = async (
    service: Service,
    sessions: { topicId: number; type: string; start: string; end: string; amountItem?: number }[],
    week = WEEK,
    zone = timezone
) => {
    const instant = (local: string) => fromZonedTime(local, zone).toISOString();
    const items = sessions.map(session => ({
        topicId: session.topicId,
        priority: 0.5,
        startTime: instant(session.start),
        endTime: instant(session.end),
        title: 'sent by the client',
        description: null,
        type: session.type,
        amountItem: session.amountItem ?? 1,
    }));
    return service.updateSessionSchedule({
        userId: LEARNER_ID,
        fromDate: instant(`${week.fromDate}T00:00:00`),
        toDate: instant(`${week.toDate}T00:00:00`),
        timezone: zone,
        updates: { schedules: { [week.fromDate]: items } } as never,
    });
};

const movedToThursday = (topicId: number) => ({
    topicId,
    type: 'flashcard',
    start: '2027-03-04T15:00:00',
    end: '2027-03-04T15:30:00',
});

const thursday = (topicId: number, title: string) => ({
    topicId,
    title,
    type: 'flashcard',
    startTime: '2027-03-04T15:00:00',
    endTime: '2027-03-04T15:30:00',
    amountItem: 1,
});

describe('an edited schedule', () => {
    it('is read back after the database is closed and opened again from the same folder', async () => {
        const spanish = await createTopic('Spanish');
        await dueForReview(spanish, 1, '2027-03-02');
        const service = await newService();
        const [generated] = await read(service);
        expect(generated.startTime.startsWith('2027-03-02')).toBe(true);

        await save(service, [movedToThursday(spanish)]);

        // Right away, although the generated week is still memoised.
        expect(await read(service)).toEqual([thursday(spanish, 'Spanish')]);

        await close();
        await open();

        expect(await read(await newService())).toEqual([thursday(spanish, 'Spanish')]);
    });

    it('is replaced by the next save of the same week, and leaves other weeks alone', async () => {
        const spanish = await createTopic('Spanish');
        await dueForReview(spanish, 1, '2027-03-02');
        await dueForReview(spanish, 2, '2027-03-09');
        const nextWeek = { fromDate: '2027-03-08', toDate: '2027-03-14' };
        const service = await newService();
        const generatedNextWeek = await read(service, nextWeek);

        await save(service, [movedToThursday(spanish)]);
        await save(service, [{ ...movedToThursday(spanish), start: '2027-03-05T09:00:00', end: '2027-03-05T09:30:00' }]);

        await close();
        await open();
        const after = await newService();

        expect(await read(after)).toEqual([
            expect.objectContaining({ startTime: '2027-03-05T09:00:00', endTime: '2027-03-05T09:30:00' }),
        ]);
        expect(generatedNextWeek).toHaveLength(1);
        expect(await read(after, nextWeek)).toEqual(generatedNextWeek);
    });

    it('still shows what becomes due in that week after the save', async () => {
        const spanish = await createTopic('Spanish');
        await dueForReview(spanish, 1, '2027-03-02');
        const service = await newService();
        await save(service, [movedToThursday(spanish)]);

        const french = await createTopic('French');
        await dueForReview(french, 2, '2027-03-03');

        const sessions = await read(await newService());
        expect(sessions.map(session => [session.title, session.startTime.slice(0, 10)])).toEqual([
            ['French', '2027-03-03'],
            ['Spanish', '2027-03-04'],
        ]);
    });

    it('drops the sessions of a deleted topic, also when the client saves them again', async () => {
        const spanish = await createTopic('Spanish');
        const french = await createTopic('French');
        const service = await newService();
        const both = [
            movedToThursday(spanish),
            { ...movedToThursday(french), start: '2027-03-05T10:00:00', end: '2027-03-05T10:30:00' },
        ];
        await save(service, both);

        await (await database()).execute(sql`delete from topics where topic_id = ${french}`);
        expect(await read(service)).toEqual([thursday(spanish, 'Spanish')]);

        await save(service, both);
        expect(await read(service)).toEqual([thursday(spanish, 'Spanish')]);
    });

    it('lands in the week the client saved, west of UTC too', async () => {
        const zone = 'America/New_York';
        const spanish = await createTopic('Spanish');
        const service = await newService();
        await save(
            service,
            [{ ...movedToThursday(spanish), start: '2027-03-07T23:00:00', end: '2027-03-07T23:30:00' }],
            WEEK,
            zone
        );

        expect(await read(service, WEEK, zone)).toEqual([
            expect.objectContaining({ startTime: '2027-03-07T23:00:00' }),
        ]);
        expect(await read(service, { fromDate: '2027-03-08', toDate: '2027-03-14' }, zone)).toEqual([]);
    });

    it('is refused as a whole when a session is malformed or outside the saved week', async () => {
        const spanish = await createTopic('Spanish');
        const service = await newService();
        await save(service, [movedToThursday(spanish)]);

        const outside = { ...movedToThursday(spanish), start: '2027-03-09T10:00:00', end: '2027-03-09T10:30:00' };
        await expect(save(service, [outside])).rejects.toMatchObject({ statusCode: 400 });
        const backwards = { ...movedToThursday(spanish), start: '2027-03-04T15:30:00', end: '2027-03-04T15:00:00' };
        await expect(save(service, [backwards])).rejects.toMatchObject({ statusCode: 400 });
        await expect(
            service.updateSessionSchedule({ userId: LEARNER_ID, ...WEEK, timezone, updates: [] as never })
        ).rejects.toMatchObject({ statusCode: 400 });

        expect(await read(service)).toEqual([thursday(spanish, 'Spanish')]);
    });
});
