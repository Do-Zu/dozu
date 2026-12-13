import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import useGenerate from '@/hooks/generate/useGenerate';
import CardImport from '../components/CardImport';
import { useGenerateFromExisting } from '../hooks/useGenerateFromExisting';

const CONTENT = 'Quang hợp là quá trình cây chuyển ánh sáng thành năng lượng. '.repeat(20);

const { axios, buttons } = vi.hoisted(() => ({
    axios: vi.fn(),
    buttons: [] as { onClick?: () => unknown }[],
}));

vi.mock('@/api/axios', () => ({ default: axios }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/useEventSource', () => ({ useEventSource: () => ({ data: null, status: 'idle' }) }));
vi.mock('@/hooks/generate/useNoProviderNotice', () => ({ useNoProviderNotice: () => () => false }));

// CardImport: the dialog sits on its second step, holding the text read from a file.
vi.mock('@/app/[locale]/generate/hooks/useReduxStore', () => ({
    useCardImportDispatch: () => vi.fn(),
    useCardImportSelector: (select: (state: unknown) => unknown) =>
        select({
            contentExtraction: { textContent: CONTENT },
            importDialog: { step: 2, importMethod: 'file', files: [], selectedMethod: 'flashcard' },
        }),
}));
vi.mock('@/app/[locale]/generate/hooks/useContentGeneration', () => ({ useContentGeneration: () => ({}) }));
vi.mock('@/app/[locale]/generate/components/import/Import', () => ({ default: () => null }));
vi.mock('@/app/[locale]/generate/components/ContentGenerationPreview', () => ({ default: () => null }));
vi.mock('@/app/[locale]/generate/detail-extract/components/ContentDetailView', () => ({ default: () => null }));
vi.mock('@/components/generative/GeneratingSkeleton', () => ({ default: () => null }));
vi.mock('@/app/loading', () => ({ default: () => null }));
vi.mock('@/components/ui/button', () => {
    const Button = (props: { onClick?: () => unknown }) => {
        buttons.push(props);
        return null;
    };
    // eslint-disable-next-line @typescript-eslint/naming-convention -- the component's exported name
    return { Button };
});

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
    buttons.length = 0;
});

// The API hands `content` to the model exactly as it arrives, so it has to arrive as text.
describe('a generation request carries the content as plain text', () => {
    it('from the card import dialog', async () => {
        renderToStaticMarkup(createElement(CardImport));
        await buttons.at(-1)!.onClick!();

        expect(sentBody().content).toBe(CONTENT);
    });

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
