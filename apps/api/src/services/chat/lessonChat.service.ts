import { hasDefaultModel, llmClient, parseModelSelection, ProviderError, type LlmClient, type ModelSelection } from '@/ai';
import { BadRequest } from '@/core/error';
import { localEmbedder } from '@/embedding';
import {
    deleteLessonChatMessages,
    insertLessonChatExchange,
    LessonChatKey,
    LessonChatMessage,
    listLessonChatMessages,
    listRecentLessonChatMessages,
} from '@/repositories/chat/lessonChat.repo';
import { embeddingRepo } from '@/repositories/embedding/embedding.repo';
import { CHAT_SYSTEM_PROMPT, chatPrompt, ChatTurn, HISTORY_MESSAGES } from './lessonChat.prompt';
import { understandQuestion } from './lessonQuestion';
import {
    formatExcerpts,
    lessonWordCount,
    QuestionScope,
    retrieveLesson,
    SEARCH_BUDGET_WORDS,
    SemanticSearch,
} from './lessonRetrieval';
import { loadLessonSource, LessonSource, LessonSourceKind } from './lessonSource';

export const MAX_QUESTION_LENGTH = 4000;

/** Low, so that answers stay close to the lesson. */
const ANSWER_TEMPERATURE = 0.3;

export interface LessonChatRepo {
    list(key: LessonChatKey): Promise<LessonChatMessage[]>;
    listRecent(key: LessonChatKey, limit: number): Promise<LessonChatMessage[]>;
    insertExchange(key: LessonChatKey, question: string, answer: string, truncated: boolean): Promise<void>;
    clear(key: LessonChatKey): Promise<void>;
}

export interface LessonChatDeps {
    llm: Pick<LlmClient, 'generate' | 'stream'>;
    repo: LessonChatRepo;
    loadSource: (topicId: number) => Promise<LessonSource | null>;
    semanticSearch: (topicId: number) => SemanticSearch;
    hasModel: () => Promise<boolean>;
}

const semanticSearchOf =
    (topicId: number): SemanticSearch =>
    async (query, topK) => {
        const rows = await embeddingRepo.findSimilarEmbeddings({
            queryEmbedding: await localEmbedder.embedOne(query),
            topicId,
            embeddingModel: localEmbedder.modelKey,
            topK,
            withText: true,
        });
        return rows.map(({ metadata, embeddedText }) => {
            const place = (metadata ?? {}) as { startTime?: number; pageNumber?: number };
            return { start: place.startTime, page: place.pageNumber, text: embeddedText };
        });
    };

const defaultDeps: LessonChatDeps = {
    llm: llmClient,
    repo: {
        list: listLessonChatMessages,
        listRecent: listRecentLessonChatMessages,
        insertExchange: insertLessonChatExchange,
        clear: deleteLessonChatMessages,
    },
    loadSource: loadLessonSource,
    semanticSearch: semanticSearchOf,
    hasModel: hasDefaultModel,
};

export interface LessonChatView {
    /** False for a lesson that is not a YouTube video or a PDF with text. */
    available: boolean;
    sourceKind: LessonSourceKind | null;
    /** Whether an AI provider and model are set up to answer. */
    providerReady: boolean;
    messages: Array<Pick<LessonChatMessage, 'messageId' | 'role' | 'content' | 'truncated' | 'createdAt'>>;
}

export interface LessonChatRequest extends LessonChatKey {
    title: string;
    message: unknown;
    /** Seconds into the video, or the PDF page the Learner is on. */
    position?: unknown;
    model?: unknown;
}

/** A position that makes no sense is left out rather than refused: it only helps the search. */
function positionOf(source: LessonSource, position: unknown): number | undefined {
    if (typeof position !== 'number' || !Number.isFinite(position) || position < 0) return undefined;
    if (source.kind === 'video') return Math.floor(position);
    return Number.isInteger(position) && position >= 1 ? position : undefined;
}

export function createLessonChatService(deps: LessonChatDeps = defaultDeps) {
    async function* answer(input: {
        key: LessonChatKey;
        title: string;
        question: string;
        source: LessonSource;
        history: ChatTurn[];
        position?: number;
        selection?: ModelSelection;
        abortSignal?: AbortSignal;
        onTruncated?: () => void;
    }): AsyncGenerator<string, void, unknown> {
        const { key, title, question, source, history, position, selection, abortSignal, onTruncated } = input;

        let understood: { scope: QuestionScope; queries: string[] } = { scope: 'part', queries: [question] };
        // a lesson that goes in whole needs no search, so no call to prepare one
        if (lessonWordCount(source) > SEARCH_BUDGET_WORDS) {
            understood = await understandQuestion({
                llm: deps.llm,
                title,
                sample: source.units.slice(0, 3).map(unit => unit.text).join(' '),
                history,
                question,
                selection,
                abortSignal,
            });
        }

        const retrieval = await retrieveLesson({
            source,
            question,
            ...understood,
            position,
            semanticSearch: deps.semanticSearch(key.topicId),
        });
        if (abortSignal?.aborted) return;

        const prompt = chatPrompt({
            title,
            kind: source.kind,
            mode: retrieval.mode,
            excerpts: formatExcerpts(source, retrieval.indices),
            position,
            history,
            question,
        });

        let reply = '';
        let failed = false;
        let truncated = false;
        try {
            const deltas = deps.llm.stream('LESSON_CHAT', prompt, {
                system: CHAT_SYSTEM_PROMPT,
                temperature: ANSWER_TEMPERATURE,
                selection,
                abortSignal,
                // the Provider may bill every request: a failure is shown once and the Learner decides
                maxRetries: 0,
                onTruncated: () => {
                    truncated = true;
                    onTruncated?.();
                },
            });
            for await (const delta of deltas) {
                reply += delta;
                yield delta;
            }
            if (!reply.trim() && !abortSignal?.aborted) throw new ProviderError('The model sent no reply', 502);
        } catch (error) {
            failed = true;
            throw error;
        } finally {
            // Also when the Learner stops the reply: what they have read stays in the conversation.
            if (!failed && reply.trim()) await deps.repo.insertExchange(key, question, reply, truncated);
        }
    }

    return {
        async overview(key: LessonChatKey): Promise<LessonChatView> {
            const [source, rows, providerReady] = await Promise.all([
                deps.loadSource(key.topicId),
                deps.repo.list(key),
                deps.hasModel(),
            ]);
            return {
                available: source !== null,
                sourceKind: source?.kind ?? null,
                providerReady,
                messages: rows.map(({ messageId, role, content, truncated, createdAt }) => ({
                    messageId,
                    role,
                    content,
                    truncated,
                    createdAt,
                })),
            };
        },

        async clear(key: LessonChatKey): Promise<void> {
            await deps.repo.clear(key);
        },

        /**
         * Checks the request now, so a bad one fails before any stream starts, then returns the reply's deltas.
         * `onTruncated` is called, after the last delta, when the reply was cut off at the model's output limit.
         */
        async start(
            request: LessonChatRequest,
            abortSignal?: AbortSignal,
            onTruncated?: () => void
        ): Promise<AsyncGenerator<string, void, unknown>> {
            const { userId, topicId, title, message } = request;
            const question = typeof message === 'string' ? message.trim() : '';
            if (!question) throw new BadRequest('A message is required');
            if (question.length > MAX_QUESTION_LENGTH) {
                throw new BadRequest(`A message is at most ${MAX_QUESTION_LENGTH} characters`);
            }
            const selection = parseModelSelection(request.model);

            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Chat is not available for this lesson');

            const key = { userId, topicId };
            const history = await deps.repo.listRecent(key, HISTORY_MESSAGES);

            return answer({
                key,
                title,
                question,
                source,
                history: history.map(({ role, content, truncated }) => ({ role, content, truncated })),
                position: positionOf(source, request.position),
                selection,
                abortSignal,
                onTruncated,
            });
        },
    };
}

export const lessonChatService = createLessonChatService();
