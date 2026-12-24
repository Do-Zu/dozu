import { describe, expect, it, vi } from 'vitest';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { createChatModelStore, currentChatModel } from '../chatModel.store';

const connection = (patch: Partial<ConnectionView>): ConnectionView => ({
    id: 'a',
    kind: 'anthropic',
    label: 'Anthropic',
    baseUrl: null,
    authType: 'api-key',
    keyHint: null,
    status: 'ok',
    isDefault: false,
    selectedModel: null,
    ...patch,
});

const two = () => [
    connection({ isDefault: true, selectedModel: 'claude-1' }),
    connection({ id: 'b', kind: 'openai', label: 'OpenAI' }),
];

function store(patch: Partial<Parameters<typeof createChatModelStore>[0]> = {}) {
    return createChatModelStore({
        listConnections: async () => two(),
        listModels: async () => [
            { connectionId: 'a', label: 'Anthropic', kind: 'anthropic', models: [{ id: 'claude-1' }] },
            { connectionId: 'b', label: 'OpenAI', kind: 'openai', models: [], error: 'no answer' },
        ],
        selectModel: async ({ connectionId, modelId }) =>
            connection({ id: connectionId, label: 'OpenAI', isDefault: true, selectedModel: modelId }),
        ...patch,
    });
}

describe('currentChatModel', () => {
    it('is the model of the default connection, or nothing', () => {
        expect(currentChatModel(null)).toBeNull();
        expect(currentChatModel([connection({ isDefault: true })])).toBeNull();
        expect(currentChatModel(two())).toMatchObject({ modelId: 'claude-1', connection: { id: 'a' } });
    });
});

describe('chat model store', () => {
    it('asks the Providers for their models only when told to, keeping each one apart', async () => {
        const listModels = vi.fn(async () => [
            { connectionId: 'b', label: 'OpenAI', kind: 'openai', models: [], error: 'no answer' },
        ]);
        const models = store({ listModels });

        await models.load();
        expect(listModels).not.toHaveBeenCalled();

        await models.loadModels();
        expect(models.getState().models?.b.error).toBe('no answer');
        expect(models.getState().loadingModels).toBe(false);
    });

    it('makes a chosen model the one default', async () => {
        const models = store();
        await models.load();

        await expect(models.select('b', 'gpt-1')).resolves.toBe(true);

        const { connections } = models.getState();
        expect(currentChatModel(connections)).toMatchObject({ modelId: 'gpt-1', connection: { id: 'b' } });
        expect(connections?.filter((c) => c.isDefault)).toHaveLength(1);
    });

    it('keeps the old choice and says why when saving fails', async () => {
        const models = store({
            selectModel: async () => {
                throw new Error('database is closed');
            },
        });
        await models.load();

        await expect(models.select('b', 'gpt-1')).resolves.toBe(false);

        expect(models.getState().saveError).toBe('database is closed');
        expect(currentChatModel(models.getState().connections)?.modelId).toBe('claude-1');
    });

    it('does not let a slower read undo a newer choice', async () => {
        let answer!: (connections: ConnectionView[]) => void;
        let reads = 0;
        const models = store({
            listConnections: () =>
                reads++ === 0 ? Promise.resolve(two()) : new Promise((resolve) => (answer = resolve)),
        });
        await models.load();

        const slow = models.load();
        await models.select('b', 'gpt-1');
        answer(two());
        await slow;

        expect(currentChatModel(models.getState().connections)?.modelId).toBe('gpt-1');
    });

    it('shows no model when the connections cannot be read', async () => {
        const models = store({
            listConnections: async () => {
                throw new Error('not found');
            },
        });

        await models.load();

        expect(models.getState().connections).toEqual([]);
    });
});
