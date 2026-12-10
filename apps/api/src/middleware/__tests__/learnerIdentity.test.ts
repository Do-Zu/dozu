import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { LEARNER_ID } from '@/desktop/learner';
import * as auth from '@/middleware/auth.middleware';
import * as helpers from '@/utils/auth/authHelpers.utils';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const request = (authorization?: string): Request =>
    ({ headers: authorization ? { authorization } : {} }) as unknown as Request;

const run = async (req: Request): Promise<{ next: jest.Mock; error?: unknown }> => {
    const next = jest.fn();
    try {
        await auth.authMiddleware(req, {} as Response, next as NextFunction);
        return { next };
    } catch (error) {
        return { next, error };
    }
};

/**
 * ADR 0001: the Desktop App and the Website run on the same Local Service and database, and there is one
 * Learner. Identity never depends on a token, a secret, a role or on which build is asking.
 */
describe('identity is always the Learner', () => {
    const credentials: Array<[string, string | undefined]> = [
        ['no Authorization header', undefined],
        ['a header that is not a token', 'Bearer not-a-token'],
        ['an expired token', `Bearer ${jwt.sign({ userId: 7 }, 'whatever', { expiresIn: -10 })}`],
        ['a token for some other user', `Bearer ${jwt.sign({ userId: 7 }, 'whatever')}`],
    ];

    it.each(credentials)('authMiddleware lets the request through as the Learner with %s', async (_label, header) => {
        const req = request(header);

        const { next, error } = await run(req);

        expect(error).toBeUndefined();
        expect(next).toHaveBeenCalledTimes(1);
        expect(helpers.getUserIdFromRequest(req)).toBe(LEARNER_ID);
    });

    it('gives the fields controllers read off req.currentUser (userId, username, email, fullName, role)', async () => {
        const req = request();

        await run(req);

        expect(req.currentUser).toMatchObject({ userId: LEARNER_ID, role: 'user' });
        expect(req.currentUser).toEqual(
            expect.objectContaining({ username: expect.any(String), email: expect.any(String) })
        );
    });

    it('resolves the Learner for a route that has no auth middleware at all', () => {
        expect(helpers.getUserIdFromRequest(request())).toBe(LEARNER_ID);
    });

    it('resolves the Learner whatever a request claims to be', () => {
        const req = request();
        req.currentUser = { userId: 7 } as unknown as Request['currentUser'];

        expect(helpers.getUserIdFromRequest(req)).toBe(LEARNER_ID);
    });
});

describe('what the Local Service no longer has', () => {
    it('has no JWT verification, no optional-login middleware and no role checks in the auth middleware', () => {
        expect(Object.keys(auth).sort()).toEqual(['authMiddleware']);
    });

    it('has no role lookups, teacher test or login payload builder in the auth helpers', () => {
        expect(Object.keys(helpers).sort()).toEqual(['getUserIdFromRequest']);
    });
});

describe('identity does not depend on the mode', () => {
    const saved = { DOZU_DESKTOP: process.env.DOZU_DESKTOP, DOZU_DATA_DIR: process.env.DOZU_DATA_DIR };

    afterEach(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    it.each([
        ['the Desktop App', { DOZU_DESKTOP: '1', DOZU_DATA_DIR: 'C:/data' }],
        ['the Website build', {}],
    ])('authMiddleware resolves the Learner in %s', async (_label, env) => {
        delete process.env.DOZU_DESKTOP;
        delete process.env.DOZU_DATA_DIR;
        Object.assign(process.env, env);
        const req = request();

        const { next, error } = await run(req);

        expect(error).toBeUndefined();
        expect(next).toHaveBeenCalledTimes(1);
        expect(req.currentUser?.userId).toBe(LEARNER_ID);
    });
});
