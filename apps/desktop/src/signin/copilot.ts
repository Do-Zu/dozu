import { SignInError, SignInExpiredError, type SignInProvider, type SignInTokens } from './types';

/**
 * GitHub Copilot sign-in (#81): GitHub's device flow, which needs no client secret. The Learner types a code on
 * github.com and Dozu waits for the answer.
 *
 * The client id is public. It belongs to the GitHub app (with device flow enabled) that the Learner is asked to
 * authorise; a fork or a developer uses its own through DOZU_GITHUB_CLIENT_ID. Without one, Dozu does not offer
 * Copilot.
 */
export const DOZU_GITHUB_CLIENT_ID = 'Ov23liQQ63GZHomKnS9I';

const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const USER_URL = 'https://api.github.com/user';
/** Read the profile, for the connection's name. A GitHub App ignores scopes and uses its own permissions. */
const SCOPE = 'read:user';
/** Refresh answers that no retry can change. */
const REFUSED_FOR_GOOD = ['bad_refresh_token', 'invalid_grant', 'incorrect_client_credentials', 'unauthorized_client'];

export interface CopilotSignInOptions {
    clientId: string;
    fetch?: typeof fetch;
    /** Waits between two polls; rejects when the Learner cancels. */
    wait?: (ms: number, signal: AbortSignal) => Promise<void>;
    now?: () => number;
}

type Reply = Record<string, unknown>;

const waitFor = (ms: number, signal: AbortSignal): Promise<void> =>
    new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        signal.addEventListener('abort', onAbort, { once: true });
    });

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const seconds = (value: unknown): number | undefined => (typeof value === 'number' && value > 0 ? value : undefined);

export function createCopilotSignIn(options: CopilotSignInOptions): SignInProvider {
    const { clientId } = options;
    const send = options.fetch ?? fetch;
    const wait = options.wait ?? waitFor;
    const now = options.now ?? Date.now;

    /** Throws when GitHub could not be asked. An OAuth refusal is a normal reply with an `error` field. */
    const post = async (url: string, body: Record<string, string>, signal?: AbortSignal): Promise<Reply> => {
        const response = await send(url, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            redirect: 'error',
            signal,
        });
        if (response.status >= 500) throw new Error(`GitHub answered ${response.status}`);
        const reply: unknown = await response.json().catch(() => undefined);
        if (typeof reply !== 'object' || reply === null) throw new Error(`GitHub answered ${response.status}`);
        return reply as Reply;
    };

    const tokensFrom = (reply: Reply, usedClientId: string): SignInTokens | undefined => {
        const accessToken = text(reply.access_token);
        if (!accessToken) return undefined;
        const lifetime = seconds(reply.expires_in);
        return {
            accessToken,
            refreshToken: text(reply.refresh_token),
            expiresAt: lifetime === undefined ? undefined : now() + lifetime * 1000,
            data: { clientId: usedClientId },
        };
    };

    /** The GitHub user name, or nothing: a sign-in does not fail because its name could not be read. */
    const accountOf = async (accessToken: string, signal: AbortSignal): Promise<string | undefined> => {
        try {
            const response = await send(USER_URL, {
                headers: {
                    Accept: 'application/vnd.github+json',
                    Authorization: `Bearer ${accessToken}`,
                    'User-Agent': 'Dozu',
                },
                redirect: 'error',
                signal,
            });
            if (!response.ok) return undefined;
            return text(((await response.json()) as Reply).login);
        } catch {
            return undefined;
        }
    };

    return {
        kind: 'copilot',

        async signIn(context) {
            const { signal } = context;
            const start = await post(DEVICE_CODE_URL, { client_id: clientId, scope: SCOPE }, signal).catch(() => {
                throw new SignInError('Could not reach GitHub. Check your connection and try again.');
            });
            const deviceCode = text(start.device_code);
            const userCode = text(start.user_code);
            const verificationUrl = text(start.verification_uri);
            if (!deviceCode || !userCode || !verificationUrl?.startsWith('https://github.com/')) {
                throw new SignInError(
                    start.error === 'device_flow_disabled'
                        ? 'Device flow is not enabled for this GitHub app.'
                        : 'GitHub refused to start the sign-in.',
                );
            }

            context.showCode({ userCode, verificationUrl });
            // the code and the link are on screen, so a browser that will not open is not the end
            await context.openInBrowser(verificationUrl).catch(() => undefined);

            let interval = seconds(start.interval) ?? 5;
            const deadline = now() + (seconds(start.expires_in) ?? 900) * 1000;
            while (now() < deadline) {
                await wait(interval * 1000, signal);
                let reply: Reply;
                try {
                    reply = await post(
                        TOKEN_URL,
                        {
                            client_id: clientId,
                            device_code: deviceCode,
                            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
                        },
                        signal,
                    );
                } catch (error) {
                    if (signal.aborted) throw error;
                    continue; // a passing network failure: the code is still good
                }

                const tokens = tokensFrom(reply, clientId);
                if (tokens) return { tokens, account: await accountOf(tokens.accessToken, signal) };
                if (reply.error === 'authorization_pending') continue;
                if (reply.error === 'slow_down') {
                    interval = seconds(reply.interval) ?? interval + 5;
                    continue;
                }
                if (reply.error === 'access_denied') throw new SignInError('The sign-in was cancelled on GitHub.');
                if (reply.error === 'expired_token') break;
                throw new SignInError('GitHub refused the sign-in.');
            }
            throw new SignInError('The code expired before it was entered. Try again.');
        },

        async refresh(tokens) {
            if (!tokens.refreshToken) throw new SignInExpiredError();
            const usedClientId = tokens.data?.clientId ?? clientId;
            // GitHub asks for no client secret when the token came from a device flow
            const reply = await post(TOKEN_URL, {
                client_id: usedClientId,
                grant_type: 'refresh_token',
                refresh_token: tokens.refreshToken,
            });
            const fresh = tokensFrom(reply, usedClientId);
            if (fresh) return fresh;
            if (REFUSED_FOR_GOOD.includes(String(reply.error))) throw new SignInExpiredError();
            throw new Error('GitHub did not renew the sign-in');
        },

        // no `revoke`: GitHub only revokes with the app's client secret, which Dozu does not have. The Learner can
        // remove Dozu under Settings → Applications on github.com.
    };
}

const clientId = process.env.DOZU_GITHUB_CLIENT_ID || DOZU_GITHUB_CLIENT_ID;

export const copilotSignIn: SignInProvider | null = clientId ? createCopilotSignIn({ clientId }) : null;
