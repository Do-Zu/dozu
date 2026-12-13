// Code that differs in the Desktop App build. The Desktop App is built with DOZU_TARGET=desktop
// (apps/web/next.config.js exposes it as NEXT_PUBLIC_DOZU_TARGET); the Website build is unchanged.
export const IS_DESKTOP_TARGET = process.env.NEXT_PUBLIC_DOZU_TARGET === 'desktop';

export type SignInFailure = 'unknown' | 'busy' | 'cancelled' | 'unavailable' | 'failed';

export type SignInReply =
    | { ok: true; signInId: string; account?: string }
    | { ok: false; error: SignInFailure; message?: string };

/** Provider sign-in, which only the Desktop App can do (apps/desktop/src/signin). No reply holds a token. */
export interface DozuSignIn {
    kinds(): Promise<string[]>;
    start(kind: string): Promise<SignInReply>;
    cancel(): Promise<void>;
    discard(signInId: string): Promise<void>;
    onCode(listener: (code: { userCode: string; verificationUrl: string }) => void): () => void;
}

type DozuBridge = { apiBase?: string; launchToken?: string; signIn?: DozuSignIn };

/** Set by the Desktop App's preload: where the Local Service listens, chosen at launch. */
export const getDozuBridge = (): DozuBridge | undefined =>
    typeof globalThis === 'undefined' ? undefined : (globalThis as { dozu?: DozuBridge }).dozu;

/** pdf.js worker: served from the app itself (apps/web/public), so it works offline and needs no CDN. */
export const pdfWorkerSrc = (): string => '/pdf.worker.min.mjs';

/**
 * Absolute URL for an API path that code writes as a relative `/api/...` fetch. In the Desktop
 * App the page lives at app://dozu, so a relative path would never reach the Local Service.
 */
export const apiUrl = (path: string): string => {
    const base = getDozuBridge()?.apiBase;
    return IS_DESKTOP_TARGET && base ? `${base.replace(/\/+$/, '')}${path}` : path;
};

export const LAUNCH_TOKEN_HEADER = 'x-dozu-launch-token';

/**
 * The per-launch token the Local Service requires on every /api request, handed over by the Desktop App's
 * preload. Empty in the Website build and when there is no bridge. Attach it ONLY to requests for the Local
 * Service (the API base), never to third-party URLs such as presigned storage links.
 */
export const getLaunchToken = (): string => (IS_DESKTOP_TARGET ? (getDozuBridge()?.launchToken ?? '') : '');

/** Headers carrying the launch token, or none (Website build). Spread into the headers of a Local Service request. */
export const launchTokenHeaders = (): Record<string, string> => {
    const token = getLaunchToken();
    return token ? { [LAUNCH_TOKEN_HEADER]: token } : {};
};

/**
 * launchTokenHeaders() when `url` is on the Local Service, none for any other URL. For URLs the server hands
 * out (signed file links), which may point anywhere; a relative URL never gets the token either.
 */
export const launchTokenHeadersFor = (url: string): Record<string, string> => {
    const base = getDozuBridge()?.apiBase;
    if (!base) return {};
    try {
        return new URL(url).origin === new URL(base).origin ? launchTokenHeaders() : {};
    } catch {
        return {};
    }
};
