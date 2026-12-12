/* eslint-disable no-undef */
const service = {
    list: jest.fn(),
    testDraft: jest.fn(),
    testStored: jest.fn(),
    add: jest.fn(),
    update: jest.fn(),
    select: jest.fn(),
    remove: jest.fn(),
};
jest.mock('@/services/ai/providerConnection.service', () => ({ providerConnectionService: service }));

import {
    addConnection,
    deleteConnection,
    listConnections,
    patchConnection,
    putSelection,
    testConnectionDraft,
    testStoredConnection,
} from '../connections.controller';

const fakeResponse = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn() });
const request = (parts: { params?: Record<string, string>; body?: unknown }) =>
    ({ params: parts.params ?? {}, validated: { body: parts.body } }) as never;

describe('Provider Connection routes', () => {
    it('GET /connections answers 200 with the list', async () => {
        const list = { connections: [], secretStorage: { available: true } };
        service.list.mockResolvedValue(list);
        const res = fakeResponse();

        await listConnections({} as never, res as never);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', data: list }));
    });

    it('POST /connections/test answers 200 with the test result, a failed test included', async () => {
        const failed = { ok: false, error: { code: 'provider_rejected_key', message: 'no' } };
        service.testDraft.mockResolvedValue(failed);
        const res = fakeResponse();

        await testConnectionDraft(request({ body: { kind: 'openai', apiKey: 'k' } }), res as never);

        expect(service.testDraft).toHaveBeenCalledWith({ kind: 'openai', apiKey: 'k' });
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: failed }));
    });

    it('POST /connections answers 201 with the connection and its models', async () => {
        const added = { connection: { id: '1' }, models: [{ id: 'm' }] };
        service.add.mockResolvedValue(added);
        const res = fakeResponse();

        await addConnection(request({ body: { kind: 'openai', label: 'L', apiKey: 'k' } }), res as never);

        expect(service.add).toHaveBeenCalledWith({ kind: 'openai', label: 'L', apiKey: 'k' });
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 201, data: added }));
    });

    it('POST /connections/:id/test tests the saved connection and ignores the body', async () => {
        service.testStored.mockResolvedValue({ ok: true, models: [] });
        const res = fakeResponse();

        await testStoredConnection(request({ params: { id: 'abc' }, body: { apiKey: 'ignored' } }), res as never);

        expect(service.testStored).toHaveBeenCalledWith('abc');
        expect(res.status).toHaveBeenCalledWith(200);
    });

    it('PATCH /connections/:id passes the id and the validated body', async () => {
        service.update.mockResolvedValue({ connection: { id: 'abc' } });
        const res = fakeResponse();

        await patchConnection(request({ params: { id: 'abc' }, body: { label: 'New' } }), res as never);

        expect(service.update).toHaveBeenCalledWith('abc', { label: 'New' });
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { connection: { id: 'abc' } } }));
    });

    it('PUT /selection passes the body to the service', async () => {
        service.select.mockResolvedValue({ connection: { id: 'abc' } });
        const res = fakeResponse();

        await putSelection(request({ body: { connectionId: 'abc', modelId: 'm' } }), res as never);

        expect(service.select).toHaveBeenCalledWith({ connectionId: 'abc', modelId: 'm' });
        expect(res.status).toHaveBeenCalledWith(200);
    });

    it('DELETE /connections/:id answers { ok: true }', async () => {
        service.remove.mockResolvedValue({ ok: true });
        const res = fakeResponse();

        await deleteConnection(request({ params: { id: 'abc' } }), res as never);

        expect(service.remove).toHaveBeenCalledWith('abc');
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { ok: true } }));
    });

    it('lets a service error through for the error middleware instead of catching it', async () => {
        service.remove.mockRejectedValue(new Error('boom'));

        await expect(deleteConnection(request({ params: { id: 'abc' } }), fakeResponse() as never)).rejects.toThrow('boom');
    });
});
