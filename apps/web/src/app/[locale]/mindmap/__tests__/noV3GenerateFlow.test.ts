import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** The mind map screens generate through `useGenerateStream` (the v4 stream) only. */
const V3_JOB_FLOW = [
    'useEventSource',
    'URL_API_GENERATE',
    'BASE_URL_STREAM_GENERATE',
    '/event/generate',
    'hooks/usePost',
    'hooks/generate/useGenerate\'',
    'executeGenerate',
];

const sourceFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) return name === '__tests__' ? [] : sourceFiles(full);
        return /\.(ts|tsx)$/.test(name) ? [full] : [];
    });

describe('mind map screens', () => {
    const mindmapDir = path.resolve(__dirname, '..');
    const topicMindmapDir = path.resolve(mindmapDir, '../topics/[topicId]/(topic)/components/mindmap');

    it.each([mindmapDir, topicMindmapDir])('do not use the v3 generate job flow (%s)', (dir) => {
        const found = sourceFiles(dir).flatMap((file) => {
            const source = readFileSync(file, 'utf8');
            return V3_JOB_FLOW.filter((marker) => source.includes(marker)).map((marker) => `${path.basename(file)}: ${marker}`);
        });
        expect(found).toEqual([]);
    });
});
