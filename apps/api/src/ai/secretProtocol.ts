/**
 * The messages the Local Service and the Desktop App's main process exchange over `process.parentPort` to read and
 * write Provider secrets (ADR 0010). Must equal apps/desktop/src/secrets/secret-protocol.ts (two packages, no shared
 * module); apps/desktop/test/secret-contract.test.ts pins the two copies together.
 */
export const SECRET_REQUEST_MESSAGE = 'dozu:secret-request';
export const SECRET_REPLY_MESSAGE = 'dozu:secret-reply';

export type SecretOperation = 'status' | 'put' | 'get' | 'delete' | 'describe';

/** Why main could not do what was asked. `unavailable`: the OS cannot encrypt. `missing`: no secret under that id. */
export type SecretError = 'unavailable' | 'missing' | 'undecryptable' | 'invalid' | 'signin_expired';

/** Service -> main. */
export interface SecretRequest {
    type: typeof SECRET_REQUEST_MESSAGE;
    requestId: string;
    op: SecretOperation;
    /** Connection id. Required for put, get and delete. */
    id?: string;
    /** The secret. Only on put. */
    value?: string;
}

/** Main -> service. The answer to the request with the same `requestId`. */
export interface SecretReply {
    type: typeof SECRET_REPLY_MESSAGE;
    requestId: string;
    ok: boolean;
    error?: SecretError;
    /** op status */
    status?: { available: boolean; backend?: string };
    /** op get. `expiresAt` (epoch ms) is set for tokens that expire (sign-in connections, #80). */
    value?: string;
    expiresAt?: number;
    /** op describe: which connections have a secret, and the last characters of it for display. Never values. */
    entries?: Array<{ id: string; hint: string }>;
}
