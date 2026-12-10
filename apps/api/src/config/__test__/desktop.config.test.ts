import { desktopOrigins, isDesktopMode, isLaunchToken, launchTokenGuard, listenHost } from '../desktop.config';

const run = (env: NodeJS.ProcessEnv, header?: string) => {
    const res: any = { statusCode: 200, body: undefined };
    res.status = (c: number) => ((res.statusCode = c), res);
    res.json = (b: unknown) => ((res.body = b), res);
    let nexted = false;
    launchTokenGuard(env)({ header: () => header } as any, res, () => (nexted = true));
    return { nexted, res };
};

describe('desktop config', () => {
    it('allows the app://dozu origin only in desktop mode', () => {
        expect(desktopOrigins({ DOZU_DESKTOP: '1' })).toEqual(['app://dozu']);
        expect(desktopOrigins({})).toEqual([]);
        expect(isDesktopMode({ DOZU_DESKTOP: '0' })).toBe(false);
        // DOZU_DATA_DIR alone is enough: the Website has no per-user data folder.
        expect(isDesktopMode({ DOZU_DATA_DIR: '/data/dozu' })).toBe(true);
        expect(isDesktopMode({})).toBe(false);
    });

    it('lets everything through when no launch token is configured (Website build)', () => {
        expect(run({}).nexted).toBe(true);
    });

    it('rejects a missing or wrong launch token and accepts the right one', () => {
        const env = { DOZU_LAUNCH_TOKEN: 'secret' };
        expect(run(env).nexted).toBe(false);
        expect(run(env).res.statusCode).toBe(401);
        expect(run(env, 'wrong').nexted).toBe(false);
        expect(run(env, 'secret').nexted).toBe(true);
    });

    it('refuses every request in the Desktop App when the launch token is missing (fails closed)', () => {
        const env = { DOZU_DESKTOP: '1' };
        expect(run(env).nexted).toBe(false);
        expect(run(env, 'anything').res.statusCode).toBe(401);
    });

    it('compares the token without accepting empty or non-string values', () => {
        expect(isLaunchToken('abc', 'abc')).toBe(true);
        expect(isLaunchToken('abd', 'abc')).toBe(false);
        expect(isLaunchToken('', 'abc')).toBe(false);
        expect(isLaunchToken(undefined, 'abc')).toBe(false);
        expect(isLaunchToken(['abc'], 'abc')).toBe(false);
    });

    it('listens on loopback only in the Desktop App', () => {
        expect(listenHost({ DOZU_DESKTOP: '1', HOST: '0.0.0.0' })).toBe('127.0.0.1');
        expect(listenHost({ DOZU_DATA_DIR: '/d' })).toBe('127.0.0.1');
        expect(listenHost({})).toBeUndefined();
    });
});
