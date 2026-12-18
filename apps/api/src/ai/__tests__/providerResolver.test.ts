/* eslint-disable no-undef */
import { streamErrorCodeOf } from '../errors';
import { createEmptyProviderResolver, createStaticProviderResolver } from '../providerResolver';

describe('EmptyProviderResolver (what runs until installProviderResolver sets the stored connections)', () => {
    it('lists no connections, instead of failing the settings screen', async () => {
        expect(await createEmptyProviderResolver().listModels()).toEqual([]);
    });

    it('says plainly that no AI provider is set up, with or without a selection', async () => {
        const resolver = createEmptyProviderResolver();

        await expect(resolver.resolve()).rejects.toThrow('No AI provider is set up yet');
        await expect(resolver.resolve({ connectionId: 'c1', modelId: 'm' })).rejects.toThrow(
            'No AI provider is set up yet'
        );
    });
});

describe('provider resolvers: failures carry a stream error code', () => {
    it('no_provider when nothing is set up, or the selected connection is unknown', async () => {
        const empty = await createEmptyProviderResolver().resolve().catch(streamErrorCodeOf);
        const unknown = await createStaticProviderResolver(
            { id: 'dev', kind: 'openai-compatible', baseUrl: 'http://127.0.0.1:1/v1' },
            'm1'
        )
            .resolve({ connectionId: 'ghost', modelId: 'm' })
            .catch(streamErrorCodeOf);

        expect(empty).toBe('no_provider');
        expect(unknown).toBe('no_provider');
    });
});

describe('StaticProviderResolver', () => {
    const connection = { id: 'dev', kind: 'openai-compatible' as const, baseUrl: 'http://127.0.0.1:1/v1' };

    it('resolves its one connection and default model', async () => {
        const resolved = await createStaticProviderResolver(connection, 'm1').resolve();

        expect(resolved.selection).toEqual({ connectionId: 'dev', modelId: 'm1' });
    });

    it('lets the caller pick another model of that connection', async () => {
        const resolved = await createStaticProviderResolver(connection, 'm1').resolve({
            connectionId: 'dev',
            modelId: 'm2',
        });

        expect(resolved.selection).toEqual({ connectionId: 'dev', modelId: 'm2' });
    });

    it('refuses a connection it does not know', async () => {
        await expect(
            createStaticProviderResolver(connection, 'm1').resolve({ connectionId: 'nope', modelId: 'm' })
        ).rejects.toThrow(/connection/i);
    });
});
