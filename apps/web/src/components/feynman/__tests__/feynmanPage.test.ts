import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import FeynmanPage from '@/app/[locale]/feynman/[topicId]/page';
import { validateFeynmanReview } from '../validateFeynman';
import type { IFeynmanReviewedResponse } from '../types';

/**
 * What the Feynman page does with a finished review and with a long explanation. The page is rendered once by React's
 * server renderer; its children are replaced so the test can call what they would call.
 */
const page = vi.hoisted(() => ({
    streams: [] as Array<{ options: any; execute: ReturnType<typeof vi.fn> }>,
    editor: null as any,
    actions: null as any,
    updateSession: vi.fn(async () => ({})),
    toast: vi.fn(),
}));

vi.mock('next/navigation', () => ({
    useParams: () => ({ topicId: '1' }),
    useSearchParams: () => new URLSearchParams('method=flashcard'),
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/generate/useGenerateStream', () => ({
    default: (options: unknown) => {
        const stream = { options, execute: vi.fn(async () => undefined) };
        page.streams.push(stream);
        return { execute: stream.execute, isGenerating: false, status: 'idle', error: null };
    },
}));
vi.mock('@/hooks/useFetch', () => ({
    default: () => ({ data: [{ front: 'Leaves', back: 'Green' }], loading: false, error: null }),
}));
vi.mock('@/services/flashcard/flashcard.service', () => ({ default: {} }));
vi.mock('@/services/feynman/feynman.service', () => ({
    feynmanService: { getSessionFeynman: vi.fn(), updateSession: page.updateSession, storageQuestions: vi.fn() },
}));
vi.mock('@/hooks/use-toast', () => ({ toast: page.toast }));
vi.mock('@/hoc/withAuth', () => ({ withAuth: (component: unknown) => component }));
vi.mock('@/components/feynman/FeynmanEditor', () => ({
    FeynmanEditor: (props: unknown) => {
        page.editor = props;
        return null;
    },
}));
vi.mock('@/components/feynman/ActionBar', () => ({
    ActionBar: (props: unknown) => {
        page.actions = props;
        return null;
    },
}));
vi.mock('@/components/feynman/ReviewedDialog', () => ({ FeynmanReviewDialog: () => null }));
vi.mock('@/components/feynman/LeftMissionPanel', () => ({ default: () => null }));
vi.mock('@/components/feynman/History', () => ({ default: () => null }));

const reviewStream = () => page.streams.find((s) => s.options.validateGeneratedData === validateFeynmanReview)!;

describe('the Feynman page', () => {
    beforeEach(() => {
        page.streams.length = 0;
        vi.clearAllMocks();
        // React's server renderer, not Testing Library's render: nothing is mounted that would need cleaning up
        // eslint-disable-next-line testing-library/no-render-in-lifecycle
        renderToStaticMarkup(createElement(FeynmanPage));
    });

    it('saves the review as soon as its stream succeeds, without waiting for another edit', () => {
        const review = { improvedExplanation: 'Better' } as IFeynmanReviewedResponse;

        reviewStream().options.onSuccess(review);

        expect(page.updateSession).toHaveBeenCalledWith(
            expect.objectContaining({ topicId: 1, method: 'flashcard', review, step: 2 }),
        );
    });

    it('sends the lesson text with the review request', async () => {
        await page.actions.onSubmit();

        expect(reviewStream().execute).toHaveBeenCalledWith(
            expect.objectContaining({
                options: { feynmanReviewOptions: { questions: [], lessonText: 'front: Leaves\nback: Green' } },
            }),
        );
    });

    it('says why instead of submitting an explanation past the limit', async () => {
        page.editor.onLengthChange(4001);

        await page.actions.onSubmit();

        expect(reviewStream().execute).not.toHaveBeenCalled();
        expect(page.toast).toHaveBeenCalledWith(
            expect.objectContaining({ description: 'messages.explanationTooLong' }),
        );
    });
});
