import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { LEARNER_ID } from '@/desktop/learner';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

type AuthModule = typeof import('@/middleware/auth.middleware');
type HelpersModule = typeof import('@/utils/auth/authHelpers.utils');

const ENV_KEYS = ['DOZU_DESKTOP', 'DOZU_DATA_DIR', 'JWT_SECRET'] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
    ENV_KEYS.forEach(key => {
        saved[key] = process.env[key];
        delete process.env[key];
    });
});

afterEach(() => {
    ENV_KEYS.forEach(key => {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
    });
});

/** The middleware reads JWT_SECRET when it loads, so load a fresh copy under the env a test set up. */
const load = (): { auth: AuthModule; helpers: HelpersModule } => {
    let loaded: { auth: AuthModule; helpers: HelpersModule } | undefined;
    jest.isolateModules(() => {
        loaded = {
            auth: require('@/middleware/auth.middleware'),
            helpers: require('@/utils/auth/authHelpers.utils'),
        };
    });
    return loaded!;
};

const request = (authorization?: string): Request =>
    ({ headers: authorization ? { authorization } : {} }) as unknown as Request;

const run = async (middleware: AuthModule['authMiddleware'], req: Request): Promise<{ next: jest.Mock; error?: unknown }> => {
    const next = jest.fn();
    try {
        await middleware(req, {} as Response, next as NextFunction);
        return { next };
    } catch (error) {
        return { next, error };
    }
};

const desktop = () => {
    process.env.DOZU_DESKTOP = '1';
};

describe('in the Desktop App, identity is the Learner', () => {
    const credentials: Array<[string, string | undefined]> = [
        ['no Authorization header', undefined],
        ['a header that is not a token', 'Bearer not-a-token'],
        ['an expired token', `Bearer ${jwt.sign({ userId: 7 }, 'whatever', { expiresIn: -10 })}`],
        ['a token for some other user', `Bearer ${jwt.sign({ userId: 7 }, 'whatever')}`],
    ];

    it.each(credentials)('authMiddleware lets the request through as the Learner with %s', async (_label, header) => {
        desktop(); // and JWT_SECRET is unset: nothing here needs a secret
        const { auth, helpers } = load();
        const req = request(header);

        const { next, error } = await run(auth.authMiddleware, req);

        expect(error).toBeUndefined();
        expect(next).toHaveBeenCalledTimes(1);
        expect(helpers.getUserIdFromRequest(req)).toBe(LEARNER_ID);
    });

    it('authMiddlewareIfHeadersPresent also treats the request as the Learner, header or not', async () => {
        desktop();
        const { auth, helpers } = load();

        for (const header of [undefined, 'Bearer not-a-token']) {
            const req = request(header);
            const { next, error } = await run(auth.authMiddlewareIfHeadersPresent, req);
            expect(error).toBeUndefined();
            expect(next).toHaveBeenCalledTimes(1);
            expect(helpers.getUserIdFromRequest(req)).toBe(LEARNER_ID);
        }
    });

    it('gives the fields controllers read off req.currentUser (userId, username, email, fullName, role)', async () => {
        desktop();
        const { auth } = load();
        const req = request();

        await run(auth.authMiddleware, req);

        expect(req.currentUser).toMatchObject({ userId: LEARNER_ID, role: 'user' });
        expect(req.currentUser).toEqual(
            expect.objectContaining({ username: expect.any(String), email: expect.any(String) })
        );
    });

    it('resolves the Learner for a route that has no auth middleware at all', () => {
        desktop();
        const { helpers } = load();

        expect(helpers.getUserIdFromRequest(request())).toBe(LEARNER_ID);
    });

    it('lets the Learner through the Student check without looking up roles', async () => {
        desktop();
        const { auth } = load();
        const { next, error } = await run(auth.validateStudent, request());

        expect(error).toBeUndefined();
        expect(next).toHaveBeenCalledTimes(1);
    });
});

describe('the Website keeps its JWT login, unchanged', () => {
    const SECRET = 'a-website-test-secret-that-is-long-enough';

    it('rejects a request without a token', async () => {
        process.env.JWT_SECRET = SECRET;
        const { auth } = load();

        const { next, error } = await run(auth.authMiddleware, request());

        expect(next).not.toHaveBeenCalled();
        expect(error).toMatchObject({ message: 'Access token is required' });
    });

    it('rejects a token signed with another secret', async () => {
        process.env.JWT_SECRET = SECRET;
        const { auth } = load();

        const { next, error } = await run(auth.authMiddleware, request(`Bearer ${jwt.sign({ userId: 7 }, 'other')}`));

        expect(next).not.toHaveBeenCalled();
        expect(error).toMatchObject({ message: 'Unauthorized: Invalid token' });
    });

    it('accepts a valid token and identifies that user, not the Learner', async () => {
        process.env.JWT_SECRET = SECRET;
        const { auth, helpers } = load();
        const req = request(`Bearer ${jwt.sign({ userId: 7 }, SECRET)}`);

        const { next, error } = await run(auth.authMiddleware, req);

        expect(error).toBeUndefined();
        expect(next).toHaveBeenCalledTimes(1);
        expect(helpers.getUserIdFromRequest(req)).toBe(7);
    });

    it('lets authMiddlewareIfHeadersPresent pass a guest through without identifying anyone', async () => {
        process.env.JWT_SECRET = SECRET;
        const { auth } = load();
        const req = request();

        const { next, error } = await run(auth.authMiddlewareIfHeadersPresent, req);

        expect(error).toBeUndefined();
        expect(next).toHaveBeenCalledTimes(1);
        expect(req.currentUser).toBeUndefined();
    });
});
