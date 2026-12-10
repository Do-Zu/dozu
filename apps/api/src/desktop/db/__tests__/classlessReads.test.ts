import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LEARNER_ID } from '@/desktop/learner';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

/**
 * ADR 0001: the Desktop App has no classes, so `topics`, `points`, `point_transactions` and `streak_events`
 * have no `class_id`. The Website models are the same definitions (no class columns), so the repositories
 * that read them run unchanged on the desktop database. These tests call the real repositories and services
 * on the real desktop database, exactly as the Local Service wires it.
 */
jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-classless-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });
});

afterEach(async () => {
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('topic reads on the desktop database', () => {
    it('creates a topic and reads it back by id, with the due-date lookup and through a package', async () => {
        const { default: topicRepo } = await import('@/repositories/topic.repo');
        const { packageRepo } = await import('@/repositories/package/package.repo');

        const created = await topicRepo.createTopicForUser({ name: 'Spanish', description: 'Verbs', userId: LEARNER_ID });
        expect(created).toMatchObject({ name: 'Spanish', description: 'Verbs' });

        const byId = await topicRepo.getTopicById(created.topicId);
        expect(byId).toMatchObject({ topicId: created.topicId, userId: LEARNER_ID, name: 'Spanish', description: 'Verbs' });
        expect(byId).not.toHaveProperty('classId');

        const topic = await topicRepo.getTopic({ userId: LEARNER_ID, topicId: created.topicId, dueDate: new Date().toISOString() });
        expect(topic).toMatchObject({ topicId: created.topicId, name: 'Spanish' });
        expect(await topicRepo.getUserIdOfTopic(created.topicId)).toEqual({ userId: LEARNER_ID });

        const pkg = await packageRepo.createPackage({ userId: LEARNER_ID, title: 'Languages' });
        const moved = await packageRepo.updateTopicInPackage({
            userId: LEARNER_ID,
            topicId: created.topicId,
            packageId: pkg.packageId,
        });
        expect(moved).toMatchObject({ topicId: created.topicId, packageId: pkg.packageId, name: 'Spanish' });
        expect(await packageRepo.getTopicsByPackageId(pkg.packageId)).toEqual([
            { topicId: created.topicId, packageId: pkg.packageId, name: 'Spanish' },
        ]);
    });
});

describe('the Learner’s points and streak on the desktop database', () => {
    it('awards points into one points row and lists them without any class', async () => {
        const { default: pointsService } = await import('@/services/gamification/points.service');

        await pointsService.awardFlashcardReview(LEARNER_ID, 1);
        await pointsService.awardTopicCompletion(LEARNER_ID, 1);

        expect(await pointsService.getUserPoints(LEARNER_ID)).toMatchObject({
            userId: LEARNER_ID,
            totalPoints: 27,
            availablePoints: 27,
            lifetimePoints: 27,
        });
        const history = await pointsService.getPointHistory(LEARNER_ID);
        expect(history.map(entry => entry.type).sort()).toEqual(['flashcard_review', 'topic_completed']);
        expect(await pointsService.getPointSummary(LEARNER_ID)).toMatchObject({ totalPoints: 27, rank: 'Beginner' });

        await pointsService.spendPoints(LEARNER_ID, 7, 'purchase', 'Test');
        expect(await pointsService.getUserPoints(LEARNER_ID)).toMatchObject({ availablePoints: 20, lifetimePoints: 27 });
        await expect(pointsService.spendPoints(LEARNER_ID, 500, 'purchase', 'Too much')).rejects.toThrow('Insufficient points');
    });

    it('starts a streak once a day on the Learner row and buys a freeze with points', async () => {
        const { default: streakService } = await import('@/services/gamification/streak.service');
        const { default: pointsService } = await import('@/services/gamification/points.service');

        expect(await streakService.getStreakStats(LEARNER_ID)).toMatchObject({ currentStreak: 0, streakFreezeCount: 0 });

        const first = await streakService.updateUserStreak(LEARNER_ID);
        expect(first).toMatchObject({ currentStreak: 1, isNewStreak: true, streakBroken: false });

        const again = await streakService.updateUserStreak(LEARNER_ID);
        expect(again).toMatchObject({ currentStreak: 1, isNewStreak: false, pointsEarned: 0 });

        expect(await streakService.getStreakStats(LEARNER_ID)).toMatchObject({ currentStreak: 1, longestStreak: 1 });

        await pointsService.awardPoints(LEARNER_ID, 100, 'test', 'Seed points');
        await streakService.buyStreakFreeze(LEARNER_ID, 100);
        expect(await streakService.getStreakStats(LEARNER_ID)).toMatchObject({ streakFreezeCount: 1 });
        await expect(streakService.buyStreakFreeze(LEARNER_ID, 100)).rejects.toThrow('Insufficient points');
    });
});
