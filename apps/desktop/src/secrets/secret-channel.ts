import {
    SECRET_REPLY_MESSAGE,
    SECRET_REQUEST_MESSAGE,
    type SecretError,
    type SecretOperation,
    type SecretReply,
} from './secret-protocol';
import type { SecretVault } from './secret-vault';

const OPERATIONS: readonly SecretOperation[] = ['status', 'put', 'get', 'delete', 'describe'];

const fail = (requestId: string, error: SecretError): SecretReply => ({ type: SECRET_REPLY_MESSAGE, requestId, ok: false, error });
const done = (requestId: string, extra: Partial<SecretReply> = {}): SecretReply => ({ type: SECRET_REPLY_MESSAGE, requestId, ok: true, ...extra });

/**
 * Answers one message from the Local Service (ADR 0010). Returns null when the message is not a secret request
 * (other message types share the channel). Never throws and never puts a secret in an error: a failure is only
 * an error code.
 */
export async function handleSecretRequest(vault: SecretVault, message: unknown): Promise<SecretReply | null> {
    if (typeof message !== 'object' || message === null) return null;
    const m = message as Record<string, unknown>;
    if (m.type !== SECRET_REQUEST_MESSAGE) return null;
    const requestId = typeof m.requestId === 'string' ? m.requestId : '';
    if (!requestId || typeof m.op !== 'string' || !OPERATIONS.includes(m.op as SecretOperation)) return fail(requestId, 'invalid');
    const id = m.id;
    if (id !== undefined && typeof id !== 'string') return fail(requestId, 'invalid');
    try {
        switch (m.op as SecretOperation) {
            case 'status':
                return done(requestId, { status: await vault.status() });
            case 'describe':
                return done(requestId, { entries: await vault.describe() });
            case 'put': {
                if (id === undefined || typeof m.value !== 'string') return fail(requestId, 'invalid');
                const r = await vault.put(id, m.value);
                return r.ok ? done(requestId) : fail(requestId, r.error);
            }
            case 'get': {
                if (id === undefined) return fail(requestId, 'invalid');
                const r = await vault.get(id);
                if (!r.ok) return fail(requestId, r.error);
                return done(requestId, r.expiresAt === undefined ? { value: r.value } : { value: r.value, expiresAt: r.expiresAt });
            }
            case 'delete': {
                if (id === undefined) return fail(requestId, 'invalid');
                const r = await vault.delete(id);
                return r.ok ? done(requestId) : fail(requestId, r.error);
            }
        }
    } catch {
        // the file could not be read or written; nothing about the cause is passed on
        return fail(requestId, 'unavailable');
    }
}
