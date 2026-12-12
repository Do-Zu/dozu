import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSecretVault, SafeStorageLike, secretHint } from '../src/secrets/secret-vault';

// A reversible fake cipher: not secure, but the bytes on disk are not the plaintext and decrypt needs the prefix.
const fakeSafeStorage = (over: Partial<SafeStorageLike> & { available?: boolean } = {}): SafeStorageLike => ({
    isEncryptionAvailable: () => over.available ?? true,
    encryptString: (s) => Buffer.from(`ENC:${Buffer.from(s, 'utf8').reverse().toString('hex')}`),
    decryptString: (b) => {
        const t = b.toString();
        if (!t.startsWith('ENC:')) throw new Error('cannot decrypt');
        return Buffer.from(t.slice(4), 'hex').reverse().toString('utf8');
    },
    ...over,
});

let dir: string;
let file: string;
beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-vault-'));
    file = path.join(dir, 'provider-secrets.json');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const KEY = 'sk-test-abcdefghijklmnopqrstuvwxyz1234';

describe('secret vault', () => {
    it('round-trips a secret and never writes the plaintext to disk', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        expect(await vault.put('conn-1', KEY)).toEqual({ ok: true });
        expect(await vault.get('conn-1')).toEqual({ ok: true, value: KEY });
        const raw = fs.readFileSync(file);
        expect(raw.includes(KEY)).toBe(false);
        expect(raw.includes(Buffer.from(KEY).toString('base64'))).toBe(false);
        const parsed = JSON.parse(raw.toString('utf8'));
        expect(parsed.version).toBe(1);
        expect(typeof parsed.entries['conn-1'].cipher).toBe('string');
        expect(fs.existsSync(`${file}.tmp`)).toBe(false);
    });

    it('survives a new vault over the same file', async () => {
        await createSecretVault({ safeStorage: fakeSafeStorage(), file }).put('a', KEY);
        expect(await createSecretVault({ safeStorage: fakeSafeStorage(), file }).get('a')).toEqual({ ok: true, value: KEY });
    });

    it('gives the last four characters as the hint for long values, nothing for short ones', async () => {
        expect(secretHint('123456789012')).toBe('…9012');
        expect(secretHint('12345678901')).toBe('…');
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        await vault.put('long', KEY);
        await vault.put('short', 'tiny');
        expect(await vault.describe()).toEqual([
            { id: 'long', hint: '…1234' },
            { id: 'short', hint: '…' },
        ]);
        expect(JSON.stringify(await vault.describe())).not.toContain(KEY);
    });

    it('reports a missing id', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        expect(await vault.get('nope')).toEqual({ ok: false, error: 'missing' });
        await vault.put('a', KEY);
        expect(await vault.get('nope')).toEqual({ ok: false, error: 'missing' });
        expect(await vault.get('toString')).toEqual({ ok: false, error: 'missing' });
    });

    it('breaks only the corrupt entry', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        await vault.put('good', KEY);
        const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
        doc.entries.garbled = { cipher: Buffer.from('not ours').toString('base64'), hint: '…' };
        doc.entries.shapeless = 'nonsense';
        doc.entries.nocipher = { hint: '…' };
        fs.writeFileSync(file, JSON.stringify(doc));
        expect(await vault.get('garbled')).toEqual({ ok: false, error: 'undecryptable' });
        expect(await vault.get('shapeless')).toEqual({ ok: false, error: 'undecryptable' });
        expect(await vault.get('nocipher')).toEqual({ ok: false, error: 'undecryptable' });
        expect(await vault.get('good')).toEqual({ ok: true, value: KEY });
        // a later put keeps the other entries as they were
        await vault.put('another', 'second-secret-value');
        expect(await vault.get('garbled')).toEqual({ ok: false, error: 'undecryptable' });
        expect(await vault.get('good')).toEqual({ ok: true, value: KEY });
    });

    it('refuses to store when the OS cannot encrypt, and writes nothing', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage({ available: false }), file });
        expect(await vault.status()).toEqual({ available: false });
        expect(await vault.put('a', KEY)).toEqual({ ok: false, error: 'unavailable' });
        expect(fs.existsSync(file)).toBe(false);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('treats the Linux basic_text backend as unavailable', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage({ getSelectedStorageBackend: () => 'basic_text' }), file });
        expect(await vault.status()).toEqual({ available: false, backend: 'basic_text' });
        expect(await vault.put('a', KEY)).toEqual({ ok: false, error: 'unavailable' });
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('is available on a real Linux password store and reports the backend', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage({ getSelectedStorageBackend: () => 'gnome_libsecret' }), file });
        expect(await vault.status()).toEqual({ available: true, backend: 'gnome_libsecret' });
    });

    it('treats an encryption that throws as unavailable and writes nothing', async () => {
        const vault = createSecretVault({
            safeStorage: fakeSafeStorage({ encryptString: () => { throw new Error('keychain locked'); } }),
            file,
        });
        expect(await vault.put('a', KEY)).toEqual({ ok: false, error: 'unavailable' });
        expect(fs.existsSync(file)).toBe(false);
    });

    it('cannot read a stored secret while the OS cannot decrypt, but keeps it', async () => {
        await createSecretVault({ safeStorage: fakeSafeStorage(), file }).put('a', KEY);
        const locked = createSecretVault({ safeStorage: fakeSafeStorage({ available: false }), file });
        expect(await locked.get('a')).toEqual({ ok: false, error: 'unavailable' });
        expect(await locked.describe()).toEqual([{ id: 'a', hint: '…1234' }]);
    });

    it('moves an unparseable file aside before writing a new one', async () => {
        fs.writeFileSync(file, '{ this is not json');
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file, now: () => 12345 });
        expect(await vault.get('a')).toEqual({ ok: false, error: 'missing' });
        expect(await vault.describe()).toEqual([]);
        expect(await vault.put('a', KEY)).toEqual({ ok: true });
        expect(fs.readFileSync(`${file}.damaged-12345`, 'utf8')).toBe('{ this is not json');
        expect(await vault.get('a')).toEqual({ ok: true, value: KEY });
    });

    it('moves a file of the wrong shape or version aside too', async () => {
        fs.writeFileSync(file, JSON.stringify({ version: 2, entries: {} }));
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file, now: () => 7 });
        await vault.put('a', KEY);
        expect(fs.existsSync(`${file}.damaged-7`)).toBe(true);
    });

    it('does not touch a damaged file on delete or reads', async () => {
        fs.writeFileSync(file, 'garbage');
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        expect(await vault.delete('a')).toEqual({ ok: true });
        await vault.get('a');
        await vault.describe();
        expect(fs.readFileSync(file, 'utf8')).toBe('garbage');
    });

    it('accepts only ids of 1 to 64 letters, digits, underscore and dash', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        for (const bad of ['', 'a b', '../x', 'a/b', 'x'.repeat(65), 'é', '__proto__ ', 'a.b']) {
            expect(await vault.put(bad, KEY)).toEqual({ ok: false, error: 'invalid' });
            expect(await vault.get(bad)).toEqual({ ok: false, error: 'invalid' });
            expect(await vault.delete(bad)).toEqual({ ok: false, error: 'invalid' });
        }
        expect(await vault.put('x'.repeat(64), KEY)).toEqual({ ok: true });
        expect(await vault.put('A_b-9', KEY)).toEqual({ ok: true });
        expect(await vault.put('a', '')).toEqual({ ok: false, error: 'invalid' });
    });

    it('does not let __proto__ pollute or hide entries', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        expect(await vault.put('__proto__', KEY)).toEqual({ ok: true });
        expect(await vault.get('__proto__')).toEqual({ ok: true, value: KEY });
        expect(({} as Record<string, unknown>).cipher).toBeUndefined();
    });

    it('lands two concurrent puts', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        const results = await Promise.all(Array.from({ length: 12 }, (_, i) => vault.put(`c${i}`, `${KEY}-${i}`)));
        expect(results.every((r) => r.ok)).toBe(true);
        expect((await vault.describe()).map((e) => e.id).sort()).toEqual(Array.from({ length: 12 }, (_, i) => `c${i}`).sort());
        expect(await vault.get('c7')).toEqual({ ok: true, value: `${KEY}-7` });
    });

    it('keeps going after one operation fails', async () => {
        // the target is a directory, so the rename over it fails
        fs.mkdirSync(file);
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        await expect(vault.put('a', KEY)).rejects.toBeTruthy();
        fs.rmSync(file, { recursive: true });
        expect(await vault.put('a', KEY)).toEqual({ ok: true });
    });

    it('deletes an entry and leaves the others', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        await vault.put('a', KEY);
        await vault.put('b', `${KEY}b`);
        expect(await vault.delete('a')).toEqual({ ok: true });
        expect(await vault.get('a')).toEqual({ ok: false, error: 'missing' });
        expect(await vault.get('b')).toEqual({ ok: true, value: `${KEY}b` });
        expect(await vault.delete('a')).toEqual({ ok: true }); // already gone
        expect(JSON.parse(fs.readFileSync(file, 'utf8')).entries.a).toBeUndefined();
    });

    it('replaces a value put twice under the same id', async () => {
        const vault = createSecretVault({ safeStorage: fakeSafeStorage(), file });
        await vault.put('a', 'first-secret-value-1111');
        await vault.put('a', 'second-secret-value-2222');
        expect(await vault.get('a')).toEqual({ ok: true, value: 'second-secret-value-2222' });
        expect(await vault.describe()).toEqual([{ id: 'a', hint: '…2222' }]);
    });
});
