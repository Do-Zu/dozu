import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';
import { learnerIdentity } from '@/desktop/learner';
import { InMemoryJobQueue } from '@/libs/queue/inMemoryJobQueue';

jest.setTimeout(120_000);

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

let dataDir: string;

beforeEach(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-onboarding-api-'));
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

const call = async (handler: (req: Request, res: Response) => Promise<unknown>) => {
    const { res, response } = respond();
    await handler({ currentUser: { ...learnerIdentity } } as unknown as Request, response);
    return res;
};

describe('POST /api/onboarding/skip', () => {
    it('is remembered, so the Learner is not asked again, and invents no preferences', async () => {
        const { onboardingController } = await import('@/controllers/onboarding/onboarding.controller');
        const { getLearner } = await import('@/controllers/learner/learner.controller');
        const before = (await call(getLearner)).body.data;

        const skipped = await call(onboardingController.skipOnboarding);
        const after = (await call(getLearner)).body.data;

        expect(skipped.statusCode).toBe(200);
        expect(before).toMatchObject({ hasCompletedOnboarding: false });
        expect(after).toMatchObject({ hasCompletedOnboarding: true, isNewUser: false });
        expect(after.preferences).toEqual(before.preferences);
    });
});
