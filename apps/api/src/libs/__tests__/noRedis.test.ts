/* eslint-disable no-undef */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const apiRoot = join(__dirname, '..', '..', '..');

function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' || name === '__test__' ? [] : sourceFiles(path);
        return path.endsWith('.ts') ? [path] : [];
    });
}

describe('ADR 0002: the Local Service does not depend on Redis', () => {
    it('declares no Redis client or Redis-backed queue dependency', () => {
        const pkg = JSON.parse(readFileSync(join(apiRoot, 'package.json'), 'utf8'));
        const declared = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });

        expect(declared.filter(name => /redis|bullmq/i.test(name))).toEqual([]);
    });

    it('imports no Redis client or Redis-backed queue anywhere in src', () => {
        const offenders = sourceFiles(join(apiRoot, 'src')).filter(file =>
            /from\s+['"](ioredis|redis|bullmq)['"]|require\(['"](ioredis|redis|bullmq)['"]\)|libs\/(redis|bullmq)/.test(
                readFileSync(file, 'utf8')
            )
        );

        expect(offenders).toEqual([]);
    });
});
