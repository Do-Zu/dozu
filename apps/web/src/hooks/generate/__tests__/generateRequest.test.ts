import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import useGenerate from '../useGenerate';
import { useGenerateFromExisting } from '../useGenerateFromExisting';

const CONTENT = 'Quang hợp là quá trình cây chuyển ánh sáng thành năng lượng. '.repeat(20);

const { axios } = vi.hoisted(() => ({ axios: vi.fn() }));

vi.mock('@/api/axios', () => ({ default: axios }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/useEventSource', () => ({ useEventSource: () => ({ data: null, status: 'idle' }) }));
vi.mock('@/hooks/generate/useNoProviderNotice', () => ({ useNoProviderNotice: () => () => false }));

/** Calls a hook in a server render, which is enough to reach the request it sends. */
const renderHook = <T>(useHook: () => T): T => {
    let result!: T;
    const Probe = () => {
        result = useHook();
        return null;
    };
    renderToStaticMarkup(createElement(Probe));
    return result;
};

const sentBody = () => {
    expect(axios).toHaveBeenCalledTimes(1);
    const [{ url, data }] = axios.mock.calls[0];
    expect(url).toBe('/generate/v3/text/llm');
    return data as { content: string };
};

beforeEach(() => {
    axios.mockReset().mockResolvedValue({ data: { data: { jobId: 'job-1' } } });
});

// The API hands `content` to the model exactly as it arrives, so it has to arrive as text.
describe('a generation request carries the content as plain text', () => {
    it('when regenerating from existing content', async () => {
        const { regenerate } = renderHook(() => useGenerateFromExisting());
        await regenerate(CONTENT, 'quiz');

        expect(sentBody().content).toBe(CONTENT);
    });

    it('from useGenerate, which the Feynman page uses', async () => {
        const { execute } = renderHook(() => useGenerate());
        await execute({ content: CONTENT, method: 'text', type: 'flashcard' });

        expect(sentBody().content).toBe(CONTENT);
    });
});
