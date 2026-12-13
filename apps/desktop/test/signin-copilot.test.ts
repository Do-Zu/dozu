import { describe, expect, it, vi } from 'vitest';
import { createCopilotSignIn } from '../src/signin/copilot';
import { SignInError, SignInExpiredError, type SignInContext } from '../src/signin/types';

const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const START = {
    device_code: 'device-secret',
    user_code: 'ABCD-1234',
    verification_uri: 'https://github.com/login/device',
    interval: 5,
    expires_in: 900,
};

/** A fake GitHub: the start reply, then one reply for each poll or refresh. */
function fakeGitHub(replies: Array<object | Error>, start: object = START) {
    const requests: Array<{ url: string; body?: Record<string, string> }> = [];
    const send = vi.fn(async (url: string, init?: RequestInit) => {
        requests.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url.endsWith('/device/code')) return Response.json(start);
        if (url === 'https://api.github.com/user') return Response.json({ login: 'octocat' });
        const reply = replies.shift();
        if (reply instanceof Error) throw reply;
        return Response.json(reply ?? { error: 'authorization_pending' });
    });
    return { send: send as unknown as typeof fetch, requests };
}

const make = (github: ReturnType<typeof fakeGitHub>) => {
    const waits: number[] = [];
    let time = 0;
    const provider = createCopilotSignIn({
        clientId: 'client-1',
        fetch: github.send,
        now: () => time,
        wait: async (ms, signal) => {
            signal.throwIfAborted();
            waits.push(ms);
            time += ms;
        },
    });
    return { provider, waits };
};

const context = (signal = new AbortController().signal) =>
    ({
        dataDir: 'unused',
        signal,
        showCode: vi.fn(),
        openInBrowser: vi.fn(async () => undefined),
    }) satisfies SignInContext;

describe('GitHub device flow', () => {
    it('shows the code, opens the page and polls until the Learner has entered it', async () => {
        const github = fakeGitHub([
            { error: 'authorization_pending' },
            { error: 'slow_down', interval: 10 },
            new Error('offline for a moment'),
            { access_token: 'gho_access' },
        ]);
        const { provider, waits } = make(github);
        const host = context();

        const result = await provider.signIn(host);

        expect(host.showCode).toHaveBeenCalledWith({
            userCode: 'ABCD-1234',
            verificationUrl: 'https://github.com/login/device',
        });
        expect(host.openInBrowser).toHaveBeenCalledWith('https://github.com/login/device');
        expect(waits).toEqual([5000, 5000, 10_000, 10_000]);
        expect(result).toEqual({
            tokens: { accessToken: 'gho_access', data: { clientId: 'client-1' } },
            account: 'octocat',
        });
        expect(github.requests[0].body).toEqual({ client_id: 'client-1', scope: 'read:user' });
        expect(github.requests.filter((request) => request.body && 'client_secret' in request.body)).toEqual([]);
    });

    it('keeps the expiry and refresh token of an expiring token', async () => {
        const { provider } = make(
            fakeGitHub([{ access_token: 'ghu_access', refresh_token: 'ghr_refresh', expires_in: 28_800 }]),
        );

        const { tokens } = await provider.signIn(context());

        expect(tokens).toMatchObject({ refreshToken: 'ghr_refresh', expiresAt: 5000 + 28_800_000 });
    });

    it.each([
        [{ error: 'access_denied' }, /cancelled on GitHub/],
        [{ error: 'expired_token' }, /expired/],
        [{ error: 'unsupported_grant_type' }, /refused/],
    ])('says what happened on %j, without the device code', async (reply, message) => {
        const { provider } = make(fakeGitHub([reply]));

        const error = await provider.signIn(context()).catch((e) => e);

        expect(error).toBeInstanceOf(SignInError);
        expect(error.message).toMatch(message);
        expect(error.message).not.toContain('device-secret');
    });

    it('gives up when the code runs out', async () => {
        const { provider, waits } = make(fakeGitHub([], { ...START, expires_in: 20 }));

        await expect(provider.signIn(context())).rejects.toThrow(/expired/);
        expect(waits).toHaveLength(4);
    });

    it('says when the GitHub app has device flow turned off', async () => {
        const { provider } = make(fakeGitHub([], { error: 'device_flow_disabled' }));

        await expect(provider.signIn(context())).rejects.toThrow(/Device flow is not enabled/);
    });

    it('never opens a page outside github.com', async () => {
        const host = context();
        const { provider } = make(fakeGitHub([], { ...START, verification_uri: 'https://evil.example/device' }));

        await expect(provider.signIn(host)).rejects.toBeInstanceOf(SignInError);
        expect(host.openInBrowser).not.toHaveBeenCalled();
    });

    it('stops polling when the Learner cancels', async () => {
        const github = fakeGitHub([]);
        const { provider } = make(github);
        const stop = new AbortController();
        const host = context(stop.signal);
        host.openInBrowser = vi.fn(async () => stop.abort());

        await expect(provider.signIn(host)).rejects.toMatchObject({ name: 'AbortError' });
        expect(github.requests.filter((request) => request.url === TOKEN_URL)).toEqual([]);
    });
});

describe('GitHub token refresh', () => {
    const old = { accessToken: 'ghu_old', refreshToken: 'ghr_old', data: { clientId: 'issued-to' } };

    it('renews without a client secret, with the client id the token was issued to', async () => {
        const github = fakeGitHub([{ access_token: 'ghu_new', refresh_token: 'ghr_new', expires_in: 100 }]);

        const fresh = await make(github).provider.refresh(old, { dataDir: 'unused' });

        expect(fresh).toMatchObject({ accessToken: 'ghu_new', refreshToken: 'ghr_new', expiresAt: 100_000 });
        expect(github.requests[0].body).toEqual({
            client_id: 'issued-to',
            grant_type: 'refresh_token',
            refresh_token: 'ghr_old',
        });
    });

    it('asks to sign in again only when GitHub refuses for good', async () => {
        const refused = make(fakeGitHub([{ error: 'bad_refresh_token' }])).provider;
        const offline = make(fakeGitHub([new Error('offline')])).provider;

        await expect(refused.refresh(old, { dataDir: 'unused' })).rejects.toBeInstanceOf(SignInExpiredError);
        await expect(offline.refresh(old, { dataDir: 'unused' })).rejects.not.toBeInstanceOf(SignInExpiredError);
    });
});
