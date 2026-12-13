import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SECRET_REPLY_MESSAGE, SECRET_REQUEST_MESSAGE } from '../src/secrets/secret-protocol';

// The two packages share no module, so pin what both sides must agree on. The union types are erased at runtime,
// so both copies are read as text and the names inside them compared.
const read = (p: string) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');
const desktop = read('../src/secrets/secret-protocol.ts');
const service = read('../../api/src/ai/secretProtocol.ts');

const union = (source: string, typeName: string): string[] => {
    const m = new RegExp(`export type ${typeName} =\\s*([^;]+);`).exec(source);
    if (!m) throw new Error(`${typeName} not found`);
    return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort();
};

describe('secret protocol: the Local Service copy equals the Desktop App copy', () => {
    it('uses the same message type strings', () => {
        expect(service).toContain(`SECRET_REQUEST_MESSAGE = '${SECRET_REQUEST_MESSAGE}'`);
        expect(service).toContain(`SECRET_REPLY_MESSAGE = '${SECRET_REPLY_MESSAGE}'`);
    });

    it('uses the same operation names', () => {
        const ops = union(desktop, 'SecretOperation');
        expect(ops).toEqual(['delete', 'describe', 'get', 'put', 'status']);
        expect(union(service, 'SecretOperation')).toEqual(ops);
    });

    it('uses the same error names', () => {
        const errors = union(desktop, 'SecretError');
        expect(errors).toEqual(['invalid', 'missing', 'signin_expired', 'unavailable', 'undecryptable']);
        expect(union(service, 'SecretError')).toEqual(errors);
    });

    it('has the same request and reply fields', () => {
        const fields = (source: string, name: string) => {
            const m = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(source);
            if (!m) throw new Error(`${name} not found`);
            return [...m[1].matchAll(/^\s{4}(\w+\??):/gm)].map((x) => x[1]).sort();
        };
        for (const name of ['SecretRequest', 'SecretReply']) {
            expect(fields(service, name)).toEqual(fields(desktop, name));
        }
    });
});
