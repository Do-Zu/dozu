/* eslint-disable no-undef */
import fs from 'node:fs';
import path from 'node:path';

/**
 * Guard for ADR 0003 / ADR 0010 (#79): a Provider's secret lives only in the Desktop App's OS-encrypted store and
 * crosses the parent port on request. The Local Service never keeps a plaintext key in its database or in its code.
 * The old admin key pool (`provider_llm_api_keys.key_value`) is gone; these checks fail if it, or anything shaped
 * like it, comes back.
 */

const srcRoot = path.resolve(__dirname, '..', '..');
const SKIPPED_DIRS = new Set(['__tests__', '__test__', 'archive', 'node_modules']);
const SOURCE_FILE = /\.(ts|js|sql)$/;

const sourceFiles = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : sourceFiles(path.join(dir, entry.name));
        return SOURCE_FILE.test(entry.name) ? [path.join(dir, entry.name)] : [];
    });

const files = sourceFiles(srcRoot).map(file => ({
    name: path.relative(srcRoot, file).split(path.sep).join('/'),
    text: fs.readFileSync(file, 'utf8'),
}));

/**
 * Column names that may look like a secret and are not one. Empty today: no table in the Local Service has a column
 * with api key, secret or token in its name. Add an entry (`'file.ts: column_name'`) only with a comment saying why
 * it never holds a Provider secret, for example a per-launch token hash or a push-notification device token.
 */
const ALLOWED_SECRET_LIKE_COLUMNS: readonly string[] = [];

const SECRET_LIKE = /(^|_)(api_?key|secret|token)(_|$)/i;
const toSnakeCase = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

/** Drizzle helpers that take a name which is not a column. */
const NOT_COLUMN_HELPERS = new Set([
    'pgTable', 'pgEnum', 'pgSchema', 'index', 'uniqueIndex', 'unique', 'foreignKey', 'primaryKey', 'check',
]);

/** Column names, from both ways a Drizzle model spells them: `text('api_key')` and the property key `apiKey: text()`. */
const columnNames = (text: string): string[] => {
    const names: string[] = [];
    for (const [, helper, name] of text.matchAll(/\b([A-Za-z]+)\(\s*['"]([A-Za-z0-9_]+)['"]/g)) {
        if (!NOT_COLUMN_HELPERS.has(helper)) names.push(name);
    }
    for (const [, key] of text.matchAll(/^\s*([A-Za-z0-9_]+)\s*:\s*[a-z]+\(/gm)) names.push(key);
    return names;
};

describe('no plaintext Provider keys in the Local Service', () => {
    it('finds the sources it is meant to scan', () => {
        expect(files.length).toBeGreaterThan(100);
        expect(files.some(file => file.name === 'models/providerConnection.model.ts')).toBe(true);
        expect(files.some(file => file.name.startsWith('desktop/db/migrations/'))).toBe(true);
    });

    it.each(['key_value', 'provider_llm_api_keys', 'keyValue'])('no source file mentions %s', forbidden => {
        // `past_key_values` is the voice model's own name for its decoder cache (ONNX graph inputs), not a secret.
        const mentions = files.filter(file => file.text.replaceAll('past_key_values', '').includes(forbidden));
        expect(mentions.map(file => file.name)).toEqual([]);
    });

    it('no model or schema defines a column named like an API key, secret or token', () => {
        const found = files
            .filter(file => /\b(pgTable|sqliteTable)\(/.test(file.text))
            .flatMap(file =>
                columnNames(file.text)
                    .filter(name => SECRET_LIKE.test(toSnakeCase(name)))
                    .map(name => `${file.name}: ${name}`)
            )
            .filter(entry => !ALLOWED_SECRET_LIKE_COLUMNS.includes(entry));

        expect(found).toEqual([]);
    });

    it('the column check really catches both spellings of a secret column', () => {
        const names = columnNames(`
            export const t = pgTable('t', {
                keyA: text('api_key').notNull(),
                refreshToken: text(),
                clientSecret: varchar('x', { length: 9 }),
            });
        `).map(toSnakeCase);

        expect(names.filter(name => SECRET_LIKE.test(name))).toEqual(
            expect.arrayContaining(['api_key', 'refresh_token', 'client_secret'])
        );
        expect(names).not.toContain('t');
    });
});
