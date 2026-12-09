/* eslint-disable no-undef */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MindmapGenerateService } from '../mindmap.generate.service';
import type { LlmClient } from '@/ai';

const map = {
    nodes: [{ id: '1', position: { x: 0, y: 0 }, data: { label: 'Plants', description: '', isRoot: true } }],
    edges: [],
};

describe('MindmapGenerateService on the LlmClient', () => {
    let file: string;
    beforeEach(() => {
        file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dozu-mindmap-')), 'notes.txt');
        fs.writeFileSync(file, 'Plants make sugar from light.');
    });

    it('returns the validated mind map the Learner’s model produced', async () => {
        const generate = jest.fn().mockResolvedValue({ data: map, rawText: JSON.stringify(map) });
        const service = new MindmapGenerateService({ generate, stream: jest.fn() } as unknown as LlmClient);

        const result = await service.generateMindmapFromFile(file, 'notes.txt');

        expect(result).toEqual(map);
        expect(generate).toHaveBeenCalledWith(
            'MIND_MAP',
            expect.stringContaining('Plants make sugar'),
            expect.any(Object)
        );
    });

    it('returns null, as before, when the model never produced a mind map', async () => {
        const generate = jest.fn().mockRejectedValue(new Error('does not match the mind map format'));
        const service = new MindmapGenerateService({ generate, stream: jest.fn() } as unknown as LlmClient);

        expect(await service.generateMindmapFromFile(file, 'notes.txt')).toBeNull();
    });
});
