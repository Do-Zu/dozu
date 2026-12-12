import { randomUUID } from 'node:crypto';
import { ServiceUnavailable } from '@/core/error';
import {
    SECRET_REPLY_MESSAGE,
    SECRET_REQUEST_MESSAGE,
    type SecretError,
    type SecretOperation,
    type SecretReply,
    type SecretRequest,
} from './secretProtocol';

/**
 * Where Provider secrets are kept: not here. The Desktop App's main process encrypts them with the OS and the Local
 * Service asks for one when it needs it (ADR 0010). Nothing in this file writes a secret to a log, an error or the
 * database.
 */
export interface SecretStore {
    status(): Promise<{ available: boolean; backend?: string }>;
    /** `expiresAt` (epoch ms) is set for tokens that expire. Rejects with a SecretStoreError when there is no secret. */
    get(id: string): Promise<{ value: string; expiresAt?: number }>;
    put(id: string, value: string): Promise<void>;
    delete(id: string): Promise<void>;
    /** Which connections have a secret and the last characters of it for display. Never values. */
    describe(): Promise<Array<{ id: string; hint: string }>>;
}

/** The Desktop App could not give or take a secret. `code` says why; the message never holds the secret. */
export class SecretStoreError extends Error {
    constructor(
        message: string,
        public readonly code: SecretError
    ) {
        super(message);
        this.name = 'SecretStoreError';
    }
}

/** How long the Desktop App has to answer before we give up. */
export const SECRET_REPLY_TIMEOUT_MS = 5_000;

/** `process.parentPort` of an Electron utilityProcess: messages arrive as events carrying `.data`. */
export interface ParentPortLike {
    on(event: 'message', listener: (event: { data?: unknown }) => void): unknown;
    postMessage(message: unknown): void;
}

const ERROR_TEXT: Record<SecretError, string> = {
    unavailable: 'The Desktop App cannot encrypt secrets on this computer',
    missing: 'No secret is stored for this connection',
    undecryptable: 'The stored secret can no longer be decrypted',
    invalid: 'The Desktop App refused the secret request',
    signin_expired: 'The sign-in for this connection has expired',
};

const isReply = (data: unknown): data is SecretReply =>
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === SECRET_REPLY_MESSAGE &&
    typeof (data as { requestId?: unknown }).requestId === 'string';

/**
 * Talks to the Desktop App's main process over its `parentPort`. Each request carries its own id and is answered by
 * the reply with that id, so concurrent requests can be answered in any order. One shared listener serves them all.
 */
export function createParentPortSecretStore(
    parentPort: ParentPortLike,
    timeoutMs: number = SECRET_REPLY_TIMEOUT_MS
): SecretStore {
    const waiting = new Map<string, (reply: SecretReply) => void>();

    parentPort.on('message', event => {
        const data = event?.data;
        if (!isReply(data)) return;
        waiting.get(data.requestId)?.(data);
    });

    const ask = (op: SecretOperation, fields: { id?: string; value?: string } = {}): Promise<SecretReply> =>
        new Promise<SecretReply>((resolve, reject) => {
            const requestId = randomUUID();
            const finish = () => {
                clearTimeout(timer);
                waiting.delete(requestId);
            };
            const timer = setTimeout(() => {
                finish();
                reject(
                    new SecretStoreError('The Desktop App did not answer the request for a secret in time', 'unavailable')
                );
            }, timeoutMs);

            waiting.set(requestId, reply => {
                finish();
                if (reply.ok) return resolve(reply);
                const code: SecretError = reply.error && reply.error in ERROR_TEXT ? reply.error : 'invalid';
                reject(new SecretStoreError(ERROR_TEXT[code], code));
            });

            const request: SecretRequest = { type: SECRET_REQUEST_MESSAGE, requestId, op, ...fields };
            parentPort.postMessage(request);
        });

    return {
        async status() {
            const reply = await ask('status');
            return reply.status ?? { available: false };
        },

        async get(id) {
            const reply = await ask('get', { id });
            if (typeof reply.value !== 'string') throw new SecretStoreError(ERROR_TEXT.invalid, 'invalid');
            return reply.expiresAt === undefined
                ? { value: reply.value }
                : { value: reply.value, expiresAt: reply.expiresAt };
        },

        async put(id, value) {
            await ask('put', { id, value });
        },

        async delete(id) {
            await ask('delete', { id });
        },

        async describe() {
            const reply = await ask('describe');
            return reply.entries ?? [];
        },
    };
}

/** Refresh a token this long before it expires, so a request never starts with one about to lapse. */
const EXPIRY_MARGIN_MS = 60_000;

/**
 * Keeps what `get` returned in memory (only), so a request does not cross to the Desktop App each time. An entry
 * lasts until `put` or `delete` of that id, or until a minute before its `expiresAt`. A failure is never kept.
 */
export function createCachingSecretStore(inner: SecretStore, now: () => number = Date.now): SecretStore {
    const cache = new Map<string, { value: string; expiresAt?: number }>();

    return {
        status: () => inner.status(),
        describe: () => inner.describe(),

        async get(id) {
            const hit = cache.get(id);
            if (hit && (hit.expiresAt === undefined || now() < hit.expiresAt - EXPIRY_MARGIN_MS)) return hit;
            cache.delete(id);

            const fresh = await inner.get(id);
            cache.set(id, fresh);
            return fresh;
        },

        async put(id, value) {
            cache.delete(id);
            await inner.put(id, value);
            cache.delete(id); // a get that overlapped the put may have cached the old value
        },

        async delete(id) {
            cache.delete(id);
            await inner.delete(id);
            cache.delete(id);
        },
    };
}

/** For a Local Service with no Desktop App behind it (the Website development build): there is nowhere to keep a secret. */
export function createUnavailableSecretStore(reason: string): SecretStore {
    const fail = (): Promise<never> => Promise.reject(new SecretStoreError(reason, 'unavailable'));
    return {
        status: async () => ({ available: false }),
        get: fail,
        put: fail,
        delete: fail,
        describe: async () => [],
    };
}

/** The store the routes use. Set once at startup by `installProviderResolver`. */
let current: SecretStore | undefined;

export function setSecretStore(store: SecretStore | undefined): void {
    current = store;
}

/** The Desktop App's secret store, or a 503 when this Local Service has none (the Website development build). */
export function getSecretStore(): SecretStore {
    if (!current) throw new ServiceUnavailable('Provider secrets need the Desktop App');
    return current;
}
