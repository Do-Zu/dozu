import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * English and Vietnamese messages say the same things: the same keys, and the same {placeholders} in each text. Checked for the
 * files of the whiteboard (common.json already differs by one key, `progress.manage`, which is not this feature's to fix).
 */
const CHECKED = ['whiteboard.json', 'lessonBoard.json'];
const root = join(__dirname, '..', '..', '..', 'messages');

const flatten = (value: unknown, prefix = ''): Record<string, string> =>
    typeof value === 'string'
        ? { [prefix]: value }
        : Object.entries((value ?? {}) as Record<string, unknown>).reduce((all, [key, inner]) => ({ ...all, ...flatten(inner, prefix ? `${prefix}.${key}` : key) }), {});

const read = (lang: string, file: string) => flatten(JSON.parse(readFileSync(join(root, lang, file), 'utf8')));
const placeholders = (text: string) => Array.from(text.matchAll(/\{(\w+)/g), (m) => m[1]).sort();

describe('messages: en and vi', () => {
    it('have the same files', () => {
        expect(readdirSync(join(root, 'vi')).sort()).toEqual(readdirSync(join(root, 'en')).sort());
    });

    for (const file of CHECKED) {
        it(`${file}: the same keys`, () => {
            expect(Object.keys(read('vi', file)).sort()).toEqual(Object.keys(read('en', file)).sort());
        });
    }

    for (const file of CHECKED) {
        it(`${file}: the same placeholders in each text`, () => {
            const en = read('en', file);
            const vi = read('vi', file);
            for (const key of Object.keys(en)) expect(placeholders(vi[key] ?? ''), key).toEqual(placeholders(en[key]));
        });
    }
});
