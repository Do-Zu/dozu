import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { ServiceUnavailable } from '@/core/error';

const PREFIX = 'dozu:v1:';
const CONTEXT = Buffer.from('dozu:desktop:provider-key');
let storageKey: Buffer | undefined;

export const initializeDesktopProviderStorage = (): void => {
    if (storageKey) return;
    const encoded = process.env.DOZU_DESKTOP_PROVIDER_STORAGE_KEY ?? '';
    delete process.env.DOZU_DESKTOP_PROVIDER_STORAGE_KEY;
    const candidate = Buffer.from(encoded, 'base64url');
    if (candidate.length !== 32 || candidate.toString('base64url') !== encoded) {
        throw new ServiceUnavailable('Windows provider credential storage is unavailable');
    }
    storageKey = candidate;
};

const getStorageKey = (): Buffer => {
    if (!storageKey) throw new ServiceUnavailable('Windows provider credential storage is unavailable');
    return storageKey;
};

export const sealDesktopProviderKey = (value: string): string => {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', getStorageKey(), nonce);
    cipher.setAAD(CONTEXT);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return PREFIX + Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64url');
};

export const openDesktopProviderKey = (value: string): string => {
    const key = getStorageKey();
    try {
        if (!value.startsWith(PREFIX)) throw new Error('Invalid envelope version');
        const encoded = value.slice(PREFIX.length);
        const envelope = Buffer.from(encoded, 'base64url');
        if (envelope.length < 28 || envelope.toString('base64url') !== encoded) throw new Error('Invalid envelope');
        const decipher = createDecipheriv('aes-256-gcm', key, envelope.subarray(0, 12));
        decipher.setAAD(CONTEXT);
        decipher.setAuthTag(envelope.subarray(12, 28));
        return Buffer.concat([decipher.update(envelope.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
        throw new ServiceUnavailable('A saved generation credential could not be opened');
    }
};
