/* eslint-disable no-undef */
import { BadRequest, Conflict, ServiceUnavailable } from '@/core/error';
import type { ProviderConnectionRepo, ProviderConnectionRow } from '@/repositories/ai/providerConnection.repo';
import { streamErrorCodeOf } from '../errors';
import { createStoredProviderResolver } from '../storedProviderResolver';
import { SecretStoreError, type SecretStore } from '../secretStore';
import type { ProviderConnection } from '../types';

const SECRET = 'sk-super-secret-value';

const row = (over: Partial<ProviderConnectionRow>): ProviderConnectionRow => ({
    id: 'c1',
    kind: 'openai',
    label: 'My OpenAI',
    baseUrl: null,
    authType: 'api-key',
    selectedModel: 'gpt-x',
    isDefault: false,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...over,
});

const repoOf = (rows: ProviderConnectionRow[]): ProviderConnectionRepo => ({
    list: async () => rows,
    getById: async id => rows.find(r => r.id === id),
    getDefault: async () => rows.find(r => r.isDefault),
    insert: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    setDefault: jest.fn(),
    promoteNextDefault: jest.fn(),
});

const secretsOf = (get: SecretStore['get'] = async () => ({ value: SECRET })): SecretStore => ({
    status: async () => ({ available: true }),
    get: jest.fn(get),
    put: jest.fn(),
    delete: jest.fn(),
    describe: jest.fn(),
});

const modelOf = (resolved: { model: unknown }) => resolved.model as { modelId: string; provider: string };

describe('createStoredProviderResolver.resolve', () => {
    const rows = [
        row({ id: 'c1', label: 'OpenAI', selectedModel: 'gpt-x', isDefault: true }),
        row({
            id: 'c2',
            kind: 'openai-compatible',
            label: 'Ollama',
            baseUrl: 'http://localhost:11434/v1',
            authType: 'none',
            selectedModel: 'llama3',
        }),
    ];

    it('uses the default connection and the model chosen on it', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets: secretsOf() });

        const resolved = await resolver.resolve();

        expect(modelOf(resolved).modelId).toBe('gpt-x');
        expect(resolved.selection).toEqual({ connectionId: 'c1', modelId: 'gpt-x' });
        expect(resolved.capabilities.structured).toBe('schema');
    });

    it('uses the connection and model the Learner picked, and its own defaults for how to ask', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets: secretsOf() });

        const resolved = await resolver.resolve({ connectionId: 'c2', modelId: 'qwen2.5' });

        expect(modelOf(resolved).modelId).toBe('qwen2.5');
        expect(resolved.selection).toEqual({ connectionId: 'c2', modelId: 'qwen2.5' });
        expect(resolved.capabilities.structured).toBe('prompt');
    });

    it('asks the secret store for the key of an api-key connection only, and only when building the model', async () => {
        const secrets = secretsOf();
        const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets });

        await resolver.resolve({ connectionId: 'c2', modelId: 'llama3' });
        expect(secrets.get).not.toHaveBeenCalled();

        await resolver.resolve({ connectionId: 'c1', modelId: 'gpt-x' });
        expect(secrets.get).toHaveBeenCalledWith('c1');
    });

    it('refuses a connection that is not stored with a 400', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets: secretsOf() });

        const failure = resolver.resolve({ connectionId: 'ghost', modelId: 'm' });

        await expect(failure).rejects.toBeInstanceOf(BadRequest);
        await expect(failure).rejects.toThrow(/Unknown connection "ghost"/);
    });

    it('answers 503 "No AI provider is set up yet" when there is no connection', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf([]), secrets: secretsOf() });

        const failure = resolver.resolve();

        await expect(failure).rejects.toBeInstanceOf(ServiceUnavailable);
        await expect(failure).rejects.toThrow('No AI provider is set up yet');
        await expect(resolver.resolve({ connectionId: 'c1', modelId: 'm' })).rejects.toBeInstanceOf(ServiceUnavailable);
    });

    it('answers 409 when the default connection has no model chosen yet', async () => {
        const resolver = createStoredProviderResolver({
            repo: repoOf([row({ label: 'OpenAI', isDefault: true, selectedModel: null })]),
            secrets: secretsOf(),
        });

        const failure = resolver.resolve();

        await expect(failure).rejects.toBeInstanceOf(Conflict);
        await expect(failure).rejects.toMatchObject({ statusCode: 409, message: 'Choose a model for OpenAI in Settings' });
    });

    it('answers 409 when connections exist but none is the default', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf([row({ isDefault: false })]), secrets: secretsOf() });

        await expect(resolver.resolve()).rejects.toBeInstanceOf(Conflict);
    });

    it.each(['missing', 'undecryptable', 'invalid'] as const)(
        'answers 409 "Reconnect" when the secret is %s, without any secret in the message',
        async code => {
            const secrets = secretsOf(async () => {
                throw new SecretStoreError(`internal ${SECRET}`, code);
            });
            const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets });

            const failure = resolver.resolve();

            await expect(failure).rejects.toBeInstanceOf(Conflict);
            await expect(failure).rejects.toMatchObject({
                statusCode: 409,
                message: 'Reconnect OpenAI: its key can no longer be read',
            });
        }
    );

    it('answers 503 when secret storage is unavailable', async () => {
        const secrets = secretsOf(async () => {
            throw new SecretStoreError('The Desktop App did not answer the request for a secret in time', 'unavailable');
        });
        const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets });

        const failure = resolver.resolve();

        await expect(failure).rejects.toBeInstanceOf(ServiceUnavailable);
        await expect(failure).rejects.toThrow(/OpenAI/);
    });

    it('does not put the key in the selection or capabilities it returns', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf(rows), secrets: secretsOf() });

        const resolved = await resolver.resolve();

        expect(JSON.stringify({ selection: resolved.selection, capabilities: resolved.capabilities })).not.toContain(SECRET);
    });
});

describe('createStoredProviderResolver.getConnection', () => {
    it('builds the connection with a lazy key, an address only when there is one, and the default way of asking', async () => {
        const secrets = secretsOf();
        const resolver = createStoredProviderResolver({
            repo: repoOf([row({ id: 'c1', kind: 'openrouter', baseUrl: 'https://proxy.example/v1' })]),
            secrets,
        });

        const connection = await resolver.getConnection('c1');

        expect(connection).toMatchObject({ id: 'c1', kind: 'openrouter', baseUrl: 'https://proxy.example/v1' });
        expect(connection.structured).toBeUndefined();
        expect(secrets.get).not.toHaveBeenCalled();
        expect(typeof connection.apiKey).toBe('function');
        expect(await (connection.apiKey as () => Promise<string>)()).toBe(SECRET);
    });

    it('has no key and no address for a keyless local connection', async () => {
        const resolver = createStoredProviderResolver({
            repo: repoOf([row({ id: 'c2', kind: 'openai-compatible', authType: 'none', baseUrl: null })]),
            secrets: secretsOf(),
        });

        const connection = await resolver.getConnection('c2');

        expect(connection.apiKey).toBeUndefined();
        expect(connection.baseUrl).toBeUndefined();
    });

    it('turns a secret failure into the Learner-facing error when the key is read', async () => {
        const resolver = createStoredProviderResolver({
            repo: repoOf([row({ id: 'c1', label: 'OpenAI' })]),
            secrets: secretsOf(async () => {
                throw new SecretStoreError('x', 'undecryptable');
            }),
        });

        const connection = await resolver.getConnection('c1');

        await expect((connection.apiKey as () => Promise<string>)()).rejects.toBeInstanceOf(Conflict);
    });

    it('refuses an unknown id with a 400', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf([]), secrets: secretsOf() });

        await expect(resolver.getConnection('ghost')).rejects.toBeInstanceOf(BadRequest);
    });
});

describe('createStoredProviderResolver.listModels', () => {
    const three = [
        row({ id: 'ok', label: 'Good', kind: 'openai' }),
        row({ id: 'down', label: 'Offline runner', kind: 'openai-compatible', authType: 'none', baseUrl: 'http://localhost:1/v1' }),
        row({ id: 'ok2', label: 'Also good', kind: 'anthropic' }),
    ];

    it('lists every connection with its models, and one failing connection does not hide the others', async () => {
        const listModelsOf = jest.fn(async (connection: ProviderConnection) => {
            if (connection.id === 'down') throw new Error('Could not reach the provider at http://localhost:1');
            return [{ id: `${connection.id}-model` }];
        });
        const resolver = createStoredProviderResolver({ repo: repoOf(three), secrets: secretsOf(), listModelsOf });

        const listed = await resolver.listModels();

        expect(listed).toEqual([
            { connectionId: 'ok', label: 'Good', kind: 'openai', models: [{ id: 'ok-model' }] },
            {
                connectionId: 'down',
                label: 'Offline runner',
                kind: 'openai-compatible',
                models: [],
                error: 'Could not reach the provider at http://localhost:1',
            },
            { connectionId: 'ok2', label: 'Also good', kind: 'anthropic', models: [{ id: 'ok2-model' }] },
        ]);
    });

    it('hands the lazy key connection to the Provider call, so the key is read per request and never returned', async () => {
        const secrets = secretsOf();
        const seen: string[] = [];
        const listModelsOf = jest.fn(async (connection: ProviderConnection) => {
            seen.push(await (connection.apiKey as () => Promise<string>)());
            return [{ id: 'm' }];
        });
        const resolver = createStoredProviderResolver({ repo: repoOf([row({ id: 'c1' })]), secrets, listModelsOf });

        const listed = await resolver.listModels();

        expect(seen).toEqual([SECRET]);
        expect(JSON.stringify(listed)).not.toContain(SECRET);
    });

    it('reports an unreadable key on that connection only, in words that hold no secret', async () => {
        const secrets = secretsOf(async id => {
            if (id === 'broken') throw new SecretStoreError(`leak ${SECRET}`, 'missing');
            return { value: SECRET };
        });
        const listModelsOf = jest.fn(async (connection: ProviderConnection) => {
            await (connection.apiKey as () => Promise<string>)();
            return [{ id: 'm' }];
        });
        const resolver = createStoredProviderResolver({
            repo: repoOf([row({ id: 'broken', label: 'Old key' }), row({ id: 'fine', label: 'Fine' })]),
            secrets,
            listModelsOf,
        });

        const listed = await resolver.listModels();

        expect(listed[0]).toMatchObject({ connectionId: 'broken', models: [], error: 'Reconnect Old key: its key can no longer be read' });
        expect(listed[1]).toMatchObject({ connectionId: 'fine', models: [{ id: 'm' }] });
        expect(listed[1]).not.toHaveProperty('error');
        expect(JSON.stringify(listed)).not.toContain(SECRET);
    });

    it('lists nothing when there is no connection', async () => {
        const resolver = createStoredProviderResolver({ repo: repoOf([]), secrets: secretsOf() });

        expect(await resolver.listModels()).toEqual([]);
    });

    it('asks the Provider on every call: model lists are not cached', async () => {
        const listModelsOf = jest.fn(async () => [{ id: 'm' }]);
        const resolver = createStoredProviderResolver({ repo: repoOf([row({})]), secrets: secretsOf(), listModelsOf });

        await resolver.listModels();
        await resolver.listModels();

        expect(listModelsOf).toHaveBeenCalledTimes(2);
    });
});

describe('createStoredProviderResolver: failures carry a stream error code', () => {
    const codeOf = (promise: Promise<unknown>) => promise.then(() => undefined, streamErrorCodeOf);

    it('no_provider when there is no connection, no default, no model, or the chosen connection is gone', async () => {
        const none = createStoredProviderResolver({ repo: repoOf([]), secrets: secretsOf() });
        const noDefault = createStoredProviderResolver({ repo: repoOf([row({})]), secrets: secretsOf() });
        const noModel = createStoredProviderResolver({
            repo: repoOf([row({ isDefault: true, selectedModel: null })]),
            secrets: secretsOf(),
        });

        expect(await codeOf(none.resolve())).toBe('no_provider');
        expect(await codeOf(noDefault.resolve())).toBe('no_provider');
        expect(await codeOf(noModel.resolve())).toBe('no_provider');
        expect(await codeOf(noDefault.resolve({ connectionId: 'ghost', modelId: 'm' }))).toBe('no_provider');
    });

    it.each(['signin_expired', 'missing', 'undecryptable'] as const)(
        'signin_required when the secret is %s',
        async secretError => {
            const secrets = secretsOf(async () => {
                throw new SecretStoreError('x', secretError);
            });
            const resolver = createStoredProviderResolver({ repo: repoOf([row({ isDefault: true })]), secrets });

            expect(await codeOf(resolver.resolve())).toBe('signin_required');
        }
    );

    it('provider_error when secret storage is unavailable', async () => {
        const secrets = secretsOf(async () => {
            throw new SecretStoreError('x', 'unavailable');
        });
        const resolver = createStoredProviderResolver({ repo: repoOf([row({ isDefault: true })]), secrets });

        expect(await codeOf(resolver.resolve())).toBe('provider_error');
    });
});
