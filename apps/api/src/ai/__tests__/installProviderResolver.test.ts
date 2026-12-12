/* eslint-disable no-undef */
import { ServiceUnavailable } from '@/core/error';
import type { ProviderConnectionRepo } from '@/repositories/ai/providerConnection.repo';
import { installProviderResolver } from '../installProviderResolver';
import { listConnectionModels } from '../index';
import { getSecretStore, setSecretStore, type ParentPortLike } from '../secretStore';
import { SECRET_REPLY_MESSAGE, type SecretRequest } from '../secretProtocol';

jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

const logger = jest.requireMock('@/utils/logger').default as Record<'info' | 'warn', jest.Mock>;

const repo: ProviderConnectionRepo = {
    list: jest.fn(async () => []),
    getById: jest.fn(),
    getDefault: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    setDefault: jest.fn(),
    promoteNextDefault: jest.fn(),
};

const parentPort = () => {
    const listeners: Array<(event: { data?: unknown }) => void> = [];
    const port: ParentPortLike = { on: (_e, l) => void listeners.push(l), postMessage: jest.fn() };
    return { port, answer: (data: unknown) => listeners.forEach(l => l({ data })) };
};

afterEach(() => setSecretStore(undefined));

describe('installProviderResolver', () => {
    it('in the Desktop App, resolves from the stored connections and shares the secret store with the routes', async () => {
        const { port, answer } = parentPort();

        const installed = installProviderResolver({ env: { DOZU_DESKTOP: '1' }, parentPort: port, repo });

        expect(installed.mode).toBe('stored');
        expect(installed.secrets).toBeDefined();
        expect(getSecretStore()).toBe(installed.secrets);
        // The installed resolver reads the repo (empty here), not the empty resolver the module starts with.
        await expect(listConnectionModels()).resolves.toEqual([]);
        expect(repo.list).toHaveBeenCalled();

        // The store really talks over the port, with the secret protocol.
        const pending = installed.secrets!.get('c1');
        const [request] = (port.postMessage as jest.Mock).mock.calls[0] as [SecretRequest];
        expect(request).toMatchObject({ op: 'get', id: 'c1' });
        answer({ type: SECRET_REPLY_MESSAGE, requestId: request.requestId, ok: true, value: 'sk-x' });
        expect(await pending).toEqual({ value: 'sk-x' });
    });

    it('also takes the stored connections when only DOZU_DATA_DIR says it is the Desktop App', () => {
        const { port } = parentPort();

        const installed = installProviderResolver({ env: { DOZU_DATA_DIR: '/data' }, parentPort: port, repo });

        expect(installed.mode).toBe('stored');
    });

    it('outside the Desktop App, builds one developer connection from DOZU_DEV_AI_*, and never logs the key', async () => {
        const env = {
            DOZU_DEV_AI_KIND: 'openai-compatible',
            DOZU_DEV_AI_BASE_URL: 'http://localhost:11434/v1',
            DOZU_DEV_AI_KEY: 'sk-dev-key-123',
            DOZU_DEV_AI_MODEL: 'llama3',
        };

        const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ data: [{ id: 'llama3' }] }),
        } as Response);

        const installed = installProviderResolver({ env, parentPort: undefined, repo });

        expect(installed).toEqual({ mode: 'dev-env' });
        await expect(listConnectionModels()).resolves.toEqual([
            { connectionId: 'dev', label: 'dev', kind: 'openai-compatible', models: [{ id: 'llama3' }] },
        ]);
        expect(fetchSpy).toHaveBeenCalledWith('http://localhost:11434/v1/models', {
            headers: { Authorization: 'Bearer sk-dev-key-123' },
            redirect: 'error',
        });
        fetchSpy.mockRestore();
        const logged = JSON.stringify([...logger.info.mock.calls, ...logger.warn.mock.calls]);
        expect(logged).toContain('openai-compatible');
        expect(logged).not.toContain('sk-dev-key-123');
        expect(() => getSecretStore()).toThrow(ServiceUnavailable);
    });

    it('ignores DOZU_DEV_AI_KIND when it is not a known kind or has no model, and says so', () => {
        const unknownKind = installProviderResolver({
            env: { DOZU_DEV_AI_KIND: 'skynet', DOZU_DEV_AI_MODEL: 'm' },
            parentPort: undefined,
            repo,
        });
        const noModel = installProviderResolver({ env: { DOZU_DEV_AI_KIND: 'openai' }, parentPort: undefined, repo });

        expect(unknownKind).toEqual({ mode: 'none' });
        expect(noModel).toEqual({ mode: 'none' });
        expect(logger.warn).toHaveBeenCalledTimes(2);
    });

    it('otherwise leaves the resolver alone and has no secret store', () => {
        const installed = installProviderResolver({ env: {}, parentPort: undefined, repo });

        expect(installed).toEqual({ mode: 'none' });
        expect(() => getSecretStore()).toThrow('Provider secrets need the Desktop App');
    });

    it('the Website build with a stray parentPort still does not use stored connections', () => {
        const { port } = parentPort();

        const installed = installProviderResolver({ env: {}, parentPort: port, repo });

        expect(installed.mode).toBe('none');
    });
});
