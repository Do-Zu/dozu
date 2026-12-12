import { beforeEach, describe, expect, it, vi } from 'vitest';

const requests = vi.hoisted(() => ({
    getRequest: vi.fn(),
    postRequest: vi.fn(),
    putRequest: vi.fn(),
    patchRequest: vi.fn(),
    deleteRequest: vi.fn(),
}));

vi.mock('@/api/api', () => requests);

import {
    createConnection,
    deleteConnection,
    listConnections,
    listModels,
    selectModel,
    testNewConnection,
    testSavedConnection,
    updateConnection,
} from '../providerConnections.service';

const SECRET = 'sk-secret-value';

const connection = {
    id: 'conn-1',
    kind: 'openai',
    label: 'OpenAI',
    baseUrl: null,
    authType: 'api-key',
    keyHint: '…1234',
    status: 'ok',
    isDefault: true,
    selectedModel: null,
};

describe('providerConnections.service', () => {
    beforeEach(() => {
        for (const request of Object.values(requests)) request.mockReset();
    });

    it('lists connections with GET /ai/connections', async () => {
        const envelope = { data: { connections: [connection], secretStorage: { available: true } } };
        requests.getRequest.mockResolvedValue(envelope);

        await expect(listConnections()).resolves.toBe(envelope);
        expect(requests.getRequest).toHaveBeenCalledWith('/ai/connections');
    });

    it('lists models with GET /ai/models', async () => {
        requests.getRequest.mockResolvedValue({ data: { connections: [] } });

        await listModels();

        expect(requests.getRequest).toHaveBeenCalledWith('/ai/models');
    });

    it('tests an unsaved connection with POST /ai/connections/test and puts the key only in the body', async () => {
        const payload = { kind: 'openai' as const, apiKey: SECRET };
        requests.postRequest.mockResolvedValue({ data: { ok: true, models: [{ id: 'gpt' }] } });

        const result = await testNewConnection(payload);

        expect(requests.postRequest).toHaveBeenCalledWith('/ai/connections/test', payload);
        expect(requests.postRequest.mock.calls[0][0]).not.toContain(SECRET);
        expect(JSON.stringify(result)).not.toContain(SECRET);
    });

    it('creates a connection with POST /ai/connections', async () => {
        const payload = { kind: 'anthropic' as const, label: 'Claude', apiKey: SECRET, makeDefault: true };
        requests.postRequest.mockResolvedValue({ data: { connection, models: [] } });

        const result = await createConnection(payload);

        expect(requests.postRequest).toHaveBeenCalledWith('/ai/connections', payload);
        expect(JSON.stringify(result)).not.toContain(SECRET);
    });

    it('tests a saved connection with no key in the request', async () => {
        requests.postRequest.mockResolvedValue({ data: { ok: false, error: { code: 'provider_unreachable', message: 'x' } } });

        await testSavedConnection('conn 1');

        expect(requests.postRequest).toHaveBeenCalledWith('/ai/connections/conn%201/test', {});
    });

    it('updates with PATCH and sends the new key only in the body', async () => {
        const payload = { label: 'Renamed', apiKey: SECRET };
        requests.patchRequest.mockResolvedValue({ data: { connection } });

        const result = await updateConnection('conn-1', payload);

        expect(requests.patchRequest).toHaveBeenCalledWith('/ai/connections/conn-1', payload);
        expect(requests.patchRequest.mock.calls[0][0]).not.toContain(SECRET);
        expect(JSON.stringify(result)).not.toContain(SECRET);
    });

    it('selects a model with PUT /ai/selection', async () => {
        const payload = { connectionId: 'conn-1', modelId: 'gpt-x' };
        requests.putRequest.mockResolvedValue({ data: { connection } });

        await selectModel(payload);

        expect(requests.putRequest).toHaveBeenCalledWith('/ai/selection', payload);
    });

    it('deletes with DELETE /ai/connections/:id', async () => {
        requests.deleteRequest.mockResolvedValue({ ok: true });

        await deleteConnection('conn-1');

        expect(requests.deleteRequest).toHaveBeenCalledWith('/ai/connections/conn-1');
    });
});
