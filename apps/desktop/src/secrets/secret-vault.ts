import fs from 'node:fs';
import path from 'node:path';
import type { SecretError } from './secret-protocol';

/**
 * The slice of Electron's `safeStorage` the vault uses, so it can be faked in tests. Electron 39 only has the
 * synchronous API (encryptString / decryptString / isEncryptionAvailable); the async variants arrived later.
 * `getSelectedStorageBackend` exists on Linux only.
 */
export interface SafeStorageLike {
    isEncryptionAvailable(): boolean;
    encryptString(plainText: string): Buffer;
    decryptString(encrypted: Buffer): string;
    getSelectedStorageBackend?(): string;
}

export interface VaultStatus {
    available: boolean;
    /** The Linux password store in use, when known. */
    backend?: string;
}

export type VaultResult<T = Record<never, never>> = ({ ok: true } & T) | { ok: false; error: SecretError };

export interface VaultEntryInfo {
    id: string;
    hint: string;
}

export interface SecretVault {
    status(): Promise<VaultStatus>;
    /** `hint` replaces the last-characters display hint, for values that are not a typed key. */
    put(id: string, value: string, hint?: string): Promise<VaultResult>;
    /** `expiresAt` (epoch ms) is set for sign-in tokens that expire (see signin/signin-vault.ts). */
    get(id: string): Promise<VaultResult<{ value: string; expiresAt?: number }>>;
    delete(id: string): Promise<VaultResult>;
    /** Ids and display hints. Never values. */
    describe(): Promise<VaultEntryInfo[]>;
}

export interface SecretVaultOptions {
    safeStorage: SafeStorageLike;
    /** Absolute path of provider-secrets.json. */
    file: string;
    /** For the damaged-file name; tests pin it. */
    now?: () => number;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const FILE_VERSION = 1;

/** `damaged`: the content is not a vault. `unreadable`: the OS would not let us read it (locked, permissions). */
type Loaded = { kind: 'ok'; entries: Record<string, unknown> } | { kind: 'missing' } | { kind: 'damaged' } | { kind: 'unreadable' };

export function isValidSecretId(id: unknown): id is string {
    return typeof id === 'string' && ID_PATTERN.test(id);
}

/** '…' plus the last four characters, but only for values long enough that four characters reveal little. */
export function secretHint(value: string): string {
    return value.length >= 12 ? `…${value.slice(-4)}` : '…';
}

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Provider secrets encrypted with the OS (ADR 0010). One ciphertext per entry, so an entry that cannot be decrypted
 * breaks only itself. There is no plaintext fallback: when the OS cannot encrypt, `put` fails and writes nothing.
 * Every operation runs one after another, so two writes can never interleave. An I/O failure rejects the promise
 * (the message channel turns it into an error code); a secret is never part of an error.
 */
export function createSecretVault(o: SecretVaultOptions): SecretVault {
    const { safeStorage, file } = o;
    const now = o.now ?? Date.now;
    let queue: Promise<unknown> = Promise.resolve();
    const serial = <T>(fn: () => Promise<T>): Promise<T> => {
        const run = queue.then(fn, fn);
        queue = run.catch(() => undefined);
        return run;
    };

    const currentStatus = (): VaultStatus => {
        let backend: string | undefined;
        try {
            backend = safeStorage.getSelectedStorageBackend?.();
        } catch {
            backend = undefined;
        }
        let encrypts = false;
        try {
            encrypts = safeStorage.isEncryptionAvailable();
        } catch {
            encrypts = false;
        }
        // on Linux without a password manager Electron "encrypts" with a hard-coded key: that is not protection
        const available = encrypts && backend !== 'basic_text';
        return backend ? { available, backend } : { available };
    };

    const load = async (): Promise<Loaded> => {
        let text: string;
        try {
            text = await fs.promises.readFile(file, 'utf8');
        } catch (e) {
            if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'missing' };
            return { kind: 'unreadable' };
        }
        try {
            const parsed = JSON.parse(text) as unknown;
            if (isRecord(parsed) && parsed.version === FILE_VERSION && isRecord(parsed.entries)) {
                return { kind: 'ok', entries: parsed.entries };
            }
        } catch {
            // falls through: unparseable
        }
        return { kind: 'damaged' };
    };

    const save = async (entries: Record<string, unknown>) => {
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        await fs.promises.writeFile(tmp, JSON.stringify({ version: FILE_VERSION, entries }, null, 2), { encoding: 'utf8', mode: 0o600 });
        await fs.promises.rename(tmp, file); // atomic replace, so a crash never leaves half a file
    };

    return {
        status: async () => currentStatus(),

        put: (id, value, hint) =>
            serial(async (): Promise<VaultResult> => {
                if (!isValidSecretId(id) || typeof value !== 'string' || value.length === 0) return { ok: false, error: 'invalid' };
                if (!currentStatus().available) return { ok: false, error: 'unavailable' };
                let cipher: string;
                try {
                    cipher = safeStorage.encryptString(value).toString('base64');
                } catch {
                    return { ok: false, error: 'unavailable' };
                }
                const loaded = await load();
                let entries: Record<string, unknown> = {};
                // a file we merely cannot read right now is not ours to move: fail, and the entries stay where they are
                if (loaded.kind === 'unreadable') throw new Error('provider-secrets.json cannot be read');
                if (loaded.kind === 'ok') entries = loaded.entries;
                else if (loaded.kind === 'damaged') {
                    // keep whatever is in there for a human; never overwrite it
                    await fs.promises.rename(file, `${file}.damaged-${now()}`);
                }
                await save({ ...entries, [id]: { cipher, hint: hint ?? secretHint(value) } });
                return { ok: true };
            }),

        get: (id) =>
            serial(async (): Promise<VaultResult<{ value: string }>> => {
                if (!isValidSecretId(id)) return { ok: false, error: 'invalid' };
                const loaded = await load();
                const entry = loaded.kind === 'ok' && Object.hasOwn(loaded.entries, id) ? loaded.entries[id] : undefined;
                if (entry === undefined) return { ok: false, error: 'missing' };
                if (!currentStatus().available) return { ok: false, error: 'unavailable' };
                const cipher = isRecord(entry) ? entry.cipher : undefined;
                if (typeof cipher !== 'string' || cipher.length === 0) return { ok: false, error: 'undecryptable' };
                try {
                    return { ok: true, value: safeStorage.decryptString(Buffer.from(cipher, 'base64')) };
                } catch {
                    return { ok: false, error: 'undecryptable' };
                }
            }),

        delete: (id) =>
            serial(async (): Promise<VaultResult> => {
                if (!isValidSecretId(id)) return { ok: false, error: 'invalid' };
                const loaded = await load();
                if (loaded.kind === 'unreadable') throw new Error('provider-secrets.json cannot be read');
                if (loaded.kind !== 'ok' || !Object.hasOwn(loaded.entries, id)) return { ok: true }; // nothing to remove
                const { [id]: _removed, ...rest } = loaded.entries;
                await save(rest);
                return { ok: true };
            }),

        describe: () =>
            serial(async () => {
                const loaded = await load();
                if (loaded.kind !== 'ok') return [];
                return Object.entries(loaded.entries)
                    .filter(([id]) => isValidSecretId(id))
                    .map(([id, entry]) => ({ id, hint: isRecord(entry) && typeof entry.hint === 'string' ? entry.hint : '…' }));
            }),
    };
}
