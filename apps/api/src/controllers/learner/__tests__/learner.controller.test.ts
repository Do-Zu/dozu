import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';
import { LEARNER_ID } from '@/desktop/learner';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-learner-api-'));
    const { startDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await startDesktopDatabase({ DOZU_DESKTOP: '1', DOZU_DATA_DIR: dataDir }, { createJobQueue: () => new InMemoryJobQueue() });
});

afterEach(async () => {
    const { stopDesktopDatabase } = await import('@/desktop/db/startDesktopDatabase');
    await stopDesktopDatabase();
    fs.rmSync(dataDir, { recursive: true, force: true });
});

const respond = () => {
    const res = { statusCode: 0, body: undefined as any };
    const response = {
        status: (code: number) => {
            res.statusCode = code;
            return response;
        },
        json: (body: unknown) => {
            res.body = body;
            return response;
        },
    };
    return { res, response: response as unknown as Response };
};

const call = async (handler: (req: Request, res: Response) => Promise<unknown>, body?: unknown) => {
    const { res, response } = respond();
    try {
        await handler({ body } as Request, response);
        return { ...res, error: undefined as unknown };
    } catch (error) {
        return { ...res, error };
    }
};

describe('GET /api/learner', () => {
    it('returns the Learner, and only what the app shows: no password hash, no role, no verification flags', async () => {
        const { getLearner } = await import('@/controllers/learner/learner.controller');

        const { statusCode, body } = await call(getLearner);

        expect(statusCode).toBe(200);
        expect(body.data).toMatchObject({ learnerId: LEARNER_ID, isNewUser: true, hasCompletedOnboarding: false });
        expect(Object.keys(body.data)).not.toEqual(expect.arrayContaining(['passwordHash']));
        expect(JSON.stringify(body.data)).not.toMatch(/password|isVerified|"role"/i);
    });
});

describe('PATCH /api/learner', () => {
    it('updates the Learner’s own details and returns them', async () => {
        const { getLearner, updateLearner } = await import('@/controllers/learner/learner.controller');

        const updated = await call(updateLearner, {
            fullName: 'Linh',
            displayName: 'Linh T.',
            bio: 'Learning Spanish',
            preferences: { dailyGoal: 20 },
        });
        const read = await call(getLearner);

        expect(updated.statusCode).toBe(200);
        expect(updated.body.data).toMatchObject({ fullName: 'Linh', displayName: 'Linh T.', bio: 'Learning Spanish' });
        expect(read.body.data).toMatchObject({ fullName: 'Linh', preferences: { dailyGoal: 20 } });
    });

    it('ignores fields that are not the Learner’s to set: id, username, email, role, password', async () => {
        const { getLearner, updateLearner } = await import('@/controllers/learner/learner.controller');

        await call(updateLearner, {
            fullName: 'Linh',
            userId: 99,
            username: 'hacker',
            email: 'hacker@example.test',
            role: 'admin',
            passwordHash: 'x',
        });

        const { default: ProfileRepository } = await import('@/repositories/profile/profile.repo');
        const row = await new ProfileRepository().getUserById(LEARNER_ID);
        expect(row).toMatchObject({ userId: LEARNER_ID, username: 'learner', email: 'learner@dozu.local', role: 'user', passwordHash: null });
        expect((await call(getLearner)).body.data.fullName).toBe('Linh');
    });

    it.each([
        ['an empty body', {}],
        ['only fields it ignores', { username: 'hacker' }],
        ['a name that is too long', { fullName: 'x'.repeat(101) }],
        ['a name that is not text', { fullName: 42 }],
        ['preferences that are not an object', { preferences: 'fast' }],
    ])('refuses %s with 400', async (_label, body) => {
        const { updateLearner } = await import('@/controllers/learner/learner.controller');

        const { error } = await call(updateLearner, body);

        expect(error).toMatchObject({ statusCode: 400 });
    });
});

describe('the Learner controller goes through ProfileService, not the repository', () => {
    afterEach(() => jest.restoreAllMocks());

    it('reads and updates the Learner via the service', async () => {
        const { default: profileService } = await import('@/services/profile/profile.service');
        const { getLearner, updateLearner } = await import('@/controllers/learner/learner.controller');
        const getUserRecord = jest.spyOn(profileService, 'getUserRecord');
        const updateUserRecord = jest.spyOn(profileService, 'updateUserRecord');

        await call(updateLearner, { fullName: 'Linh' });
        await call(getLearner);

        expect(updateUserRecord).toHaveBeenCalledWith(LEARNER_ID, { fullName: 'Linh' });
        expect(getUserRecord).toHaveBeenCalledWith(LEARNER_ID);
    });

    it('answers 404 when the Learner row is missing', async () => {
        const { default: profileService } = await import('@/services/profile/profile.service');
        const { getLearner } = await import('@/controllers/learner/learner.controller');
        const { NotFoundError } = await import('@/core/error');
        jest.spyOn(profileService, 'getUserRecord').mockRejectedValue(new NotFoundError('User not found'));

        const { error } = await call(getLearner);

        expect(error).toMatchObject({ statusCode: 404 });
    });

    it('does not import the repository at all', () => {
        const source = fs.readFileSync(path.resolve(__dirname, '../learner.controller.ts'), 'utf8');

        expect(source).not.toMatch(/repositories\//);
    });
});
