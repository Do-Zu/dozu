import { getInputSetByTopicId } from '@/repositories/inputSet.repo';
import { extractPdfText } from '@/services/pdf/pdfText.service';
import { localFileStore } from '@/services/uploads/files/localFileStore.service';
import logger from '@/utils/logger';
import { wordPieces } from './lessonWords';

export type LessonSourceKind = 'video' | 'pdf';

/** One stretch of the lesson's own text, with the place a citation points back to. */
export interface LessonUnit {
    text: string;
    /** Video only: seconds from the start. */
    start?: number;
    /** PDF only: page number, from 1. */
    page?: number;
}

/** What the chat of a lesson is grounded in, in lesson order. */
export interface LessonSource {
    kind: LessonSourceKind;
    units: LessonUnit[];
}

const WORDS_PER_PDF_CHUNK = 120;
/** Reading a PDF takes a while and its file never changes, so the last few stay in memory. */
const PDF_CACHE_SIZE = 4;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The stored YouTube transcript (`{startTime, endTime, text}` segments). Anything else has no units. */
export function unitsFromTranscript(content: unknown): LessonUnit[] {
    if (!Array.isArray(content)) return [];
    return content.flatMap((segment: { text?: unknown; startTime?: unknown }) => {
        const text = typeof segment?.text === 'string' ? clean(segment.text) : '';
        const start = Number(segment?.startTime ?? 0);
        return text ? [{ text, start: Number.isFinite(start) ? start : 0 }] : [];
    });
}

/** Each page cut into chunks of about `wordsPerChunk` words. No chunk spans two pages. */
export function unitsFromPages(pages: string[], wordsPerChunk = WORDS_PER_PDF_CHUNK): LessonUnit[] {
    return pages.flatMap((raw, index) => {
        const words = wordPieces(clean(raw ?? ''));
        const units: LessonUnit[] = [];
        for (let at = 0; at < words.length; at += wordsPerChunk) {
            units.push({ text: words.slice(at, at + wordsPerChunk).join('').trim(), page: index + 1 });
        }
        return units;
    });
}

export interface LessonSourceDeps {
    getInputSet: (topicId: number) => Promise<{ contentType: string | null; metadata: unknown } | undefined>;
    readPdfPages: (fileKey: string) => Promise<string[]>;
}

const defaultDeps: LessonSourceDeps = {
    getInputSet: topicId => getInputSetByTopicId(topicId),
    readPdfPages: async fileKey => (await extractPdfText((await localFileStore.read(fileKey)).content)).pages,
};

export function createLessonSourceLoader(deps: LessonSourceDeps = defaultDeps) {
    const pdfCache = new Map<string, LessonUnit[]>();

    const pdfUnits = async (fileKey: string): Promise<LessonUnit[]> => {
        const cached = pdfCache.get(fileKey);
        if (cached) return cached;

        const units = unitsFromPages(await deps.readPdfPages(fileKey));
        pdfCache.set(fileKey, units);
        if (pdfCache.size > PDF_CACHE_SIZE) pdfCache.delete(pdfCache.keys().next().value as string);
        return units;
    };

    /**
     * The text of a lesson, or `null` when it cannot be chatted about: not a YouTube video or a PDF, no transcript, a
     * scanned PDF without text, or a file that can no longer be read.
     */
    return async function loadLessonSource(topicId: number): Promise<LessonSource | null> {
        const inputSet = await deps.getInputSet(topicId);
        const metadata = (inputSet?.metadata ?? {}) as { content?: unknown; fileKey?: unknown };

        if (inputSet?.contentType === 'youtube') {
            const units = unitsFromTranscript(metadata.content);
            return units.length > 0 ? { kind: 'video', units } : null;
        }

        if (inputSet?.contentType === 'file' && typeof metadata.fileKey === 'string') {
            try {
                const units = await pdfUnits(metadata.fileKey);
                return units.length > 0 ? { kind: 'pdf', units } : null;
            } catch (error) {
                logger.warn(`Lesson chat: the file of topic ${topicId} could not be read: ${(error as Error).message}`);
                return null;
            }
        }

        return null;
    };
}

export const loadLessonSource = createLessonSourceLoader();
