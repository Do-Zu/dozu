import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { localServiceEnv, localServiceSpec, resolveLocalServiceEntry } from '../src/service/local-service';

describe('local service spec', () => {
    it('builds the environment from the assigned port, token and data dir', () => {
        const env = localServiceEnv(
            { port: 5000, token: 't0k', attempt: 1 },
            { dataDir: 'C:\Users\Nguyễn\AppData\Roaming\Dozu', baseEnv: { PATH: 'x', ALLOWED_ORIGINS: 'https://evil.example' } },
        );
        expect(env).toMatchObject({
            PORT: '5000', HOST: '127.0.0.1', DOZU_DESKTOP: '1', DOZU_LAUNCH_TOKEN: 't0k', NODE_ENV: 'production',
            DOZU_DATA_DIR: 'C:\Users\Nguyễn\AppData\Roaming\Dozu', PATH: 'x',
            ALLOWED_ORIGINS: '', // the inherited value is not trusted; origins come from the app
        });
    });

    it('forks the entry in a utility process with that environment and reports pid and exit', () => {
        const calls: any[] = [];
        let exit: (c: number) => void = () => {};
        const api = {
            fork: (m: string, a: string[], o: any) => {
                calls.push({ m, a, o });
                return { pid: 99, on: (_e: 'exit', l: (c: number) => void) => (exit = l), kill: () => true };
            },
        };
        const spec = localServiceSpec({ utilityProcess: api, entry: 'E:\api\index.js', dataDir: 'D:\data', log: () => {}, baseEnv: {} });
        const proc = spec.launch({ port: 1234, token: 'abc', attempt: 1 });
        let code: number | null = -1;
        proc.onExit((c) => (code = c));
        exit(5);
        expect(calls[0].m).toBe('E:\api\index.js');
        expect(calls[0].o.env.PORT).toBe('1234');
        expect(calls[0].o.cwd).toBe('D:\data');
        expect(proc.pid).toBe(99);
        expect(code).toBe(5);
        expect(spec).toMatchObject({ name: 'local-service', readinessPath: '/health', tokenHeader: 'x-dozu-launch-token' });
    });

    it('finds apps/api/dist/index.js next to the desktop app, with an override', () => {
        expect(resolveLocalServiceEntry(path.join('r', 'apps', 'desktop'), {})).toBe(path.resolve('r', 'apps', 'api', 'dist', 'index.js'));
        expect(resolveLocalServiceEntry('x', { DOZU_API_ENTRY: 'custom.js' })).toBe(path.resolve('custom.js'));
    });
});
