/**
 * What one Provider's sign-in is. Each sign-in Provider is one file (or folder) here that exports one of these, plus
 * one line in `./index.ts`. Storing, refreshing on time, handing the token to the Local Service and the UI's calls
 * are shared (signin-vault.ts, signin-controller.ts), so a new Provider writes only the three functions below.
 * See apps/api/src/ai/providers/README.md.
 */
export interface SignInProvider {
    /** The same kind as the Local Service definition (apps/api/src/ai/providers). */
    kind: string;
    signIn(context: SignInContext): Promise<SignInResult>;
    /** New tokens for old ones. Throw SignInExpiredError when only signing in again can help. */
    refresh(tokens: SignInTokens, context: RefreshContext): Promise<SignInTokens>;
    /** Tells the Provider to forget the sign-in. Best effort. */
    revoke?(tokens: SignInTokens, context: RefreshContext): Promise<void>;
}

/** Kept encrypted by the OS (ADR 0010). Only `accessToken` ever leaves the main process, for the Local Service. */
export interface SignInTokens {
    accessToken: string;
    /** Omit on refresh to keep the previous one. */
    refreshToken?: string;
    /** Epoch milliseconds. Leave out for a token that does not expire. */
    expiresAt?: number;
    /** Anything else needed to refresh or revoke, such as an issued client id. Omit on refresh to keep it. */
    data?: Record<string, string>;
}

export interface RefreshContext {
    /** The Desktop App's data folder, for non-secret state such as a stable installation id. */
    dataDir: string;
}

export interface SignInContext extends RefreshContext {
    /** Opens an https page in the system browser. */
    openInBrowser(url: string): Promise<void>;
    /** Device flow: shows the code in Dozu and copies it to the clipboard. */
    showCode(code: DeviceCode): void;
    /** Aborted when the Learner cancels. Stop waiting and close any listener. */
    signal: AbortSignal;
}

export interface DeviceCode {
    userCode: string;
    verificationUrl: string;
}

export interface SignInResult {
    tokens: SignInTokens;
    /** Who signed in, for the connection's default name. Never a token. */
    account?: string;
}

/** A failure the Learner can read. Its message is shown as is, so it must hold no token, code or URL with secrets. */
export class SignInError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'SignInError';
    }
}

export class SignInExpiredError extends Error {
    constructor() {
        super('The sign-in has expired');
        this.name = 'SignInExpiredError';
    }
}
