import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { EMBEDDING_MODEL_FOLDER, localServiceEnv, localServiceSpec, resolveEmbeddingModelDir, resolveLocalServiceEntry } from '../src/service/local-service';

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

    it('points the service at the packaged embedding model, or leaves it to the development folder', () => {
        const resources = path.join('C:', 'Program Files', 'Dozu', 'resources');
        expect(resolveEmbeddingModelDir({ isPackaged: true, resourcesPath: resources, env: {} })).toBe(path.join(resources, 'models', EMBEDDING_MODEL_FOLDER));
        expect(resolveEmbeddingModelDir({ isPackaged: false, resourcesPath: resources, env: {} })).toBeUndefined();
        expect(resolveEmbeddingModelDir({ isPackaged: true, resourcesPath: resources, env: { DOZU_EMBEDDING_MODEL_DIR: 'm' } })).toBe(path.resolve('m'));
        const env = (embeddingModelDir?: string) => localServiceEnv({ port: 1, token: 't', attempt: 1 }, { dataDir: 'd', baseEnv: {}, embeddingModelDir });
        expect(env('X:\\models\\m').DOZU_EMBEDDING_MODEL_DIR).toBe('X:\\models\\m');
        expect(env()).not.toHaveProperty('DOZU_EMBEDDING_MODEL_DIR');
    });

    it('the folder name matches the Local Service model folder', () => {
        const model = fs.readFileSync(path.resolve(__dirname, '..', '..', 'api', 'src', 'embedding', 'model.ts'), 'utf8');
        expect(model).toContain(`folder: '${EMBEDDING_MODEL_FOLDER}'`);
    });

    it('finds apps/api/dist/index.js next to the desktop app, with an override', () => {
        expect(resolveLocalServiceEntry(path.join('r', 'apps', 'desktop'), {})).toBe(path.resolve('r', 'apps', 'api', 'dist', 'index.js'));
        expect(resolveLocalServiceEntry('x', { DOZU_API_ENTRY: 'custom.js' })).toBe(path.resolve('custom.js'));
    });

    it('hands the launch token to the process by environment only: not in its arguments, not in the log', () => {
        const calls: any[] = [];
        const logged: string[] = [];
        const api = { fork: (m: string, a: string[], o: any) => (calls.push({ m, a, o }), { pid: 1, on: () => {}, kill: () => true }) };
        const spec = localServiceSpec({ utilityProcess: api, entry: 'E:\api\index.js', dataDir: 'D:\data', log: (l) => logged.push(l), baseEnv: {} });
        spec.launch({ port: 1234, token: 'tok-9f8e7d', attempt: 1 });
        expect(calls[0].o.env.DOZU_LAUNCH_TOKEN).toBe('tok-9f8e7d');
        expect(JSON.stringify(calls[0].a)).not.toContain('tok-9f8e7d');
        expect(logged.join(' ')).not.toContain('tok-9f8e7d');
    });

    it('the main process never puts the token on the command line, in a log line, or in settings', () => {
        const main = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'main.ts'), 'utf8');
        const preload = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'preload.ts'), 'utf8');
        expect(main).not.toMatch(/additionalArguments/);
        expect(preload).not.toMatch(/process\.argv/);
        const logLines = main.split(/\r?\n/).filter((l) => /\blog\(|console\./.test(l));
        expect(logLines.filter((l) => /token/i.test(l))).toEqual([]);
    });
});
