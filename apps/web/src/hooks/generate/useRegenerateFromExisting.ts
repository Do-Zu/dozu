'use client';

import { useMemo, useState } from 'react';
import { toast } from '@/hooks/use-toast';
import { ISseData } from '@/types/generate';
import useGenerateStream from './useGenerateStream';
import { regenerateRequest, validateRegeneratedItems } from './regenerateFromExisting';
import type { RegenerateTarget } from './regenerateFromExisting';

/**
 * Generates a quiz (or flashcards) from content the Learner already has, over the v4 stream, and keeps what the
 * screens around it need: the reply, whether the preview is open, and Stop / Try again.
 *
 *     const { regenerate, stop, retry, isGenerating, previewOpen, setPreviewOpen, generated, status } =
 *         useRegenerateFromExisting();
 *     await regenerate(content, 'quiz');   // resolves when the generation has ended, however it ended
 *
 * - There is no automatic retry. `retry()` sends the last request again when the Learner asks.
 * - A failure is explained by a toast (from `useGenerateStream`); `error` carries `{ message, code }`.
 * - `generated` is the reply in the shape `useContentGeneration` and `ContentGenerationPreview` read, `null` until
 *   the generation has completed; pass it with `status` as their `sseData` and `sseStatus`.
 */
export function useRegenerateFromExisting() {
    const [targetType, setTargetType] = useState<RegenerateTarget | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);

    const stream = useGenerateStream<object[]>({
        validateGeneratedData: validateRegeneratedItems,
        onSuccess() {
            setPreviewOpen(true);
            toast({ description: 'Content created', variant: 'default' });
        },
    });
    const { execute, reset, status, data } = stream;

    const generated = useMemo<ISseData | null>(() => {
        if (status !== 'completed' || !data || !targetType) return null;
        return {
            jobId: '',
            timestamp: '',
            status: 'completed',
            data: { data, text: '', timestamp: '', type: targetType },
        };
    }, [status, data, targetType]);

    const regenerate = async (content: string, type: RegenerateTarget) => {
        setTargetType(type);
        await execute(regenerateRequest(content, type));
    };

    return {
        regenerate,
        stop: stream.stop,
        retry: stream.retry,
        reset,
        status,
        isGenerating: stream.isGenerating,
        error: stream.error,
        /** The parsed reply once completed. */
        data,
        generated,
        targetType,
        previewOpen,
        setPreviewOpen,
    };
}
