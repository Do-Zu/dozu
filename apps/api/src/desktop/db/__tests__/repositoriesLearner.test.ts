import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { LEARNER_ID } from '@/desktop/learner';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

/**
 * ADR 0001 keeps every user_id column and every repository query as it is; the Learner is just the one
 * user they all run for. These tests call the real, unmodified repositories on the real desktop database,
 * exactly as the Local Service wires it, with the Learner's id and nothing else.
 */
jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-repos-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });
});

afterEach(async () => {
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const database = async () => (await import('@/libs/drizzleClient.lib')).db();

const createTopic = async (userId: number): Promise<number> => {
    const result = await (await database()).execute(
        sql`insert into topics (user_id, name) values (${userId}, 'Spanish') returning topic_id`
    );
    return (result.rows[0] as { topic_id: number }).topic_id;
};

describe('repositories run for the Learner unchanged', () => {
    it('ProfileRepository reads and updates the Learner by their id', async () => {
        const { default: ProfileRepository } = await import('@/repositories/profile/profile.repo');
        const profiles = new ProfileRepository();

        const before = await profiles.getUserById(LEARNER_ID);
        expect(before).toMatchObject({ userId: LEARNER_ID, isNewUser: true, hasCompletedOnboarding: false });

        await profiles.updateProfile(LEARNER_ID, { fullName: 'Linh', preferences: { dailyGoal: 20 } });

        expect(await profiles.getUserById(LEARNER_ID)).toMatchObject({
            userId: LEARNER_ID,
            fullName: 'Linh',
            preferences: { dailyGoal: 20 },
        });
    });

    it('FlashcardRepo stores cards in a topic that belongs to the Learner', async () => {
        const { default: flashcardRepo } = await import('@/repositories/flashcard/v2/flashcard.repo');
        const topicId = await createTopic(LEARNER_ID);

        const cards = await flashcardRepo.insertFlashcards([
            { topicId, front: 'hola', back: 'hello' },
            { topicId, front: 'adiós', back: 'goodbye' },
        ]);

        expect(cards.map(card => card.front)).toEqual(['hola', 'adiós']);
        expect(await flashcardRepo.getFlashcardMissingTracking(topicId, LEARNER_ID)).toHaveLength(2);
    });

    it('BacklogRepo keeps the Learner’s backlog, keyed by their user_id', async () => {
        const { default: flashcardRepo } = await import('@/repositories/flashcard/v2/flashcard.repo');
        const { backlogRepo } = await import('@/repositories/backlog/backlog.repo');
        const topicId = await createTopic(LEARNER_ID);
        const cards = await flashcardRepo.insertFlashcards([
            { topicId, front: 'uno', back: 'one' },
            { topicId, front: 'dos', back: 'two' },
        ]);

        const added = await backlogRepo.addItems(
            LEARNER_ID,
            topicId,
            cards.map(card => ({ flashcardId: card.flashcardId, source: 'manual' as const }))
        );

        expect(added).toEqual({ added: 2, skipped: 0 });
        expect(await backlogRepo.countActiveByTopic(LEARNER_ID, topicId)).toBe(2);
    });

    it('records belong to the Learner row: a user_id that is not the Learner is refused by the foreign key', async () => {
        await expect(createTopic(LEARNER_ID)).resolves.toEqual(expect.any(Number));
        await expect(createTopic(LEARNER_ID + 1000)).rejects.toThrow();
    });
});
