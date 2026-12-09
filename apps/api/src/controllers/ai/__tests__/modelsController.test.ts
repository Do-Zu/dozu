/* eslint-disable no-undef */
const ai = { listConnectionModels: jest.fn() };
jest.mock('@/ai', () => ({ listConnectionModels: ai.listConnectionModels }));

import { modelsController } from '../models.controller';

const fakeResponse = () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    return res;
};

describe('GET /ai/models', () => {
    it('answers with the connections and the models the Learner can choose from', async () => {
        const connections = [
            { connectionId: '7', label: 'OpenRouter', kind: 'openai-compatible', models: [{ id: 'm' }] },
        ];
        ai.listConnectionModels.mockResolvedValue(connections);
        const res = fakeResponse();

        await modelsController.listModels({} as never, res as never);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: { connections } }));
    });
});
