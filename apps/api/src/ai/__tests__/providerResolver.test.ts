/* eslint-disable no-undef */
import { createLegacyDbProviderResolver, type LegacyDefaultSetting } from '../providerResolver';

const setting: LegacyDefaultSetting = {
    provider: { providerId: 7, name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
    apiKey: { keyId: 3, keyValue: 'sk-test' },
    model: { name: 'deepseek/deepseek-chat' },
};

const nameOf = (resolved: { model: unknown }) => resolved.model as { modelId: string; provider: string };

describe('LegacyDbProviderResolver (until Provider Connections are stored, #79)', () => {
    it('turns the database default into one openai-compatible connection and its default model', async () => {
        const resolver = createLegacyDbProviderResolver(async () => setting);

        const resolved = await resolver.resolve();

        expect(nameOf(resolved).modelId).toBe('deepseek/deepseek-chat');
        expect(nameOf(resolved).provider.startsWith('7')).toBe(true);
        expect(resolved.selection).toEqual({ connectionId: '7', modelId: 'deepseek/deepseek-chat' });
    });

    it('keeps asking for JSON mode, as the old client did, since the providers in that table support it', async () => {
        const resolved = await createLegacyDbProviderResolver(async () => setting).resolve();

        expect(resolved.capabilities.structured).toBe('json');
    });

    it('lets the Learner pick another model of the same connection', async () => {
        const resolver = createLegacyDbProviderResolver(async () => setting);

        const resolved = await resolver.resolve({ connectionId: '7', modelId: 'meta-llama/llama-4-maverick' });

        expect(nameOf(resolved).modelId).toBe('meta-llama/llama-4-maverick');
    });

    it('refuses a connection it does not know', async () => {
        const resolver = createLegacyDbProviderResolver(async () => setting);

        await expect(resolver.resolve({ connectionId: 'nope', modelId: 'm' })).rejects.toThrow(/connection/i);
    });

    it('says plainly that no Provider is set up when the database has no default', async () => {
        const resolver = createLegacyDbProviderResolver(async () => {
            throw new Error('No default LLM provider found');
        });

        await expect(resolver.resolve()).rejects.toThrow(/provider/i);
    });

    it('needs an address on the default provider', async () => {
        const resolver = createLegacyDbProviderResolver(async () => ({
            ...setting,
            provider: { ...setting.provider, baseUrl: null },
        }));

        await expect(resolver.resolve()).rejects.toThrow(/address/i);
    });

    it('lists the models the database offers for the default connection, and never the key', async () => {
        const readModels = jest
            .fn()
            .mockResolvedValue([{ name: 'deepseek/deepseek-chat' }, { name: 'meta-llama/llama-4-maverick' }]);
        const resolver = createLegacyDbProviderResolver(async () => setting, readModels);

        const connections = await resolver.listModels();

        expect(readModels).toHaveBeenCalledWith(7, 3);
        expect(connections).toEqual([
            {
                connectionId: '7',
                label: 'OpenRouter',
                kind: 'openai-compatible',
                models: [{ id: 'deepseek/deepseek-chat' }, { id: 'meta-llama/llama-4-maverick' }],
            },
        ]);
        expect(JSON.stringify(connections)).not.toContain('sk-test');
    });

    it('lists nothing when no Provider is set up, instead of failing the settings screen', async () => {
        const resolver = createLegacyDbProviderResolver(async () => {
            throw new Error('No default LLM provider found');
        });

        expect(await resolver.listModels()).toEqual([]);
    });
});
