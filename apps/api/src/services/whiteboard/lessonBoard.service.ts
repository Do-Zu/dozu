import {
    hasDefaultModel,
    llmClient,
    parseModelSelection,
    StructuredOutputError,
    type LlmClient,
    type ModelSelection,
} from '@/ai';
import { answerCheckSchema, boardSchema, type WhiteboardAnswerCheck, type WhiteboardBoard } from '@/ai/schemas';
import { extractJson } from '@/ai/structured';
import { BadRequest, CodedError, NotFoundError } from '@/core/error';
import {
    deleteLessonBoard,
    findLessonBoard,
    replaceLessonBoard,
    modifyLessonBoard,
    type LessonBoardChange,
    type LessonBoardKey,
    type LessonBoardRow,
    type NewLessonBoard,
} from '@/repositories/whiteboard/lessonBoard.repo';
import { loadLessonSource, type LessonSource, type LessonSourceKind } from '@/services/chat/lessonSource';
import { boardCheck, verifyBoard, type BoardLanguage } from './boardChecks';
import { readMessages, readObjections, type StoredMessage, type StoredObjection } from './boardMessages';
import { parseBoardPatch, type SavedLearnerItems } from './boardPatch';
import { kindPromptOf, parseBoardKind, parsePassage, readPassage, type BoardKind, type BoardPassage } from './boardPassage';
import { checkAnswerCheck, LEARNER_ANSWER_MAX, prepareLearnerAnswer, saysSomething } from './replyChecks';
import {
    ANSWER_CHECK_SYSTEM_PROMPT,
    answerCheckPrompt,
    BOARD_SYSTEM_PROMPT,
    boardPrompt,
    type PromptBoard,
} from './whiteboard.prompt';

export const MAX_CONFUSION_LENGTH = 500;
export const MAX_SCREEN_NOTE_LENGTH = 300;
/** F17: after this many tries that are not right the app offers "Show the answer" beside the reply. */
export const TRIES_BEFORE_OFFER = 2;

export type AnswerVerdict = WhiteboardAnswerCheck['verdict'];

export interface StoredAnswer {
    text: string;
    verdict: AnswerVerdict;
    /** `null` when the reply failed its checks twice: the web client writes a plain pointer instead. */
    reply: string | null;
}

/** `progress` of the table, as this step writes it. */
export interface StoredProgress {
    language: BoardLanguage;
    answers: StoredAnswer[];
    /** The learner asked for the answer. */
    shown: boolean;
    /** What is typed in the box and not checked yet. */
    draft: string;
    /** What is typed in the question box and not sent yet (one text field at a time: each keeps its own text). */
    askDraft: string;
    /** "I disagree", with what the tutor judged. Step 5 reads it to withhold the review card (F24). */
    objections: StoredObjection[];
    /** The learner still disagrees after the tutor's reply (F24). */
    stillDisagrees: boolean;
}

/** What the box holds, which only leaves the service once the learner has filled it or asked for it. */
export interface AnswerReveal {
    title: string;
    idea: string[];
    /** The label of the lesson line that says it, and its words. */
    at: string;
    quote: string;
}

/** The board as the web client may see it: no hidden idea and no text for the box. */
export interface BoardView {
    shape: WhiteboardBoard['shape'];
    question: string;
    parts: Array<{ id: string; title: string; note: string; source: 'lesson' | 'added'; at: string }>;
    links: Array<{ from: string; to: string; label: string }>;
    slotPartId: string;
}

export interface BoardSnapshot {
    boardId: number;
    passage: BoardPassage;
    kind: BoardKind;
    confusion: string;
    language: BoardLanguage;
    view: BoardView;
    learnerItems: SavedLearnerItems | null;
    draft: string;
    answers: StoredAnswer[];
    shown: boolean;
    answer: AnswerReveal | null;
    /** The questions and answers about this board, in the order they were asked. */
    messages: StoredMessage[];
    askDraft: string;
    /** The corrections are empty until the box is filled: a correction can state the answer. */
    objections: StoredObjection[];
    /** A tutor's verdict said the board is wrong or too simple. With `stillDisagrees` it withholds the review card (F24). */
    doubted: boolean;
    stillDisagrees: boolean;
    step: LessonBoardRow['step'];
    updatedAt: string;
}

export interface BoardOverview {
    /** False for a lesson that is not a YouTube video or a PDF with text (F1). */
    available: boolean;
    sourceKind: LessonSourceKind | null;
    providerReady: boolean;
    board: BoardSnapshot | null;
}

/** Why a question goes to the lesson chat instead of a board. */
export type ChatReason = 'term' | 'better_chat' | 'failed_checks';

export type MakeOutcome =
    | { outcome: 'board'; board: BoardSnapshot }
    | { outcome: 'chat'; reason: ChatReason }
    | { outcome: 'needs_screen' };

export interface AnswerResult {
    verdict: AnswerVerdict;
    reply: string | null;
    /** How many answers the board has now, this one included. */
    tries: number;
    /** The box is filled by this answer. */
    answer: AnswerReveal | null;
    /** With `answer`: the objections with their corrections, which were withheld until now. */
    objections?: StoredObjection[];
}

export interface LessonBoardRepo {
    find(key: LessonBoardKey): Promise<LessonBoardRow | undefined>;
    replace(key: LessonBoardKey, board: NewLessonBoard): Promise<LessonBoardRow>;
    /** Works the change out from the row as it is at the write; returning nothing writes nothing. */
    modify(
        key: LessonBoardKey,
        boardId: number,
        change: (row: LessonBoardRow) => LessonBoardChange | undefined
    ): Promise<LessonBoardRow | undefined>;
    remove(key: LessonBoardKey): Promise<void>;
}

export interface LessonBoardDeps {
    llm: Pick<LlmClient, 'generate'>;
    repo: LessonBoardRepo;
    loadSource: (topicId: number) => Promise<LessonSource | null>;
    hasModel: () => Promise<boolean>;
}

const defaultDeps: LessonBoardDeps = {
    llm: llmClient,
    repo: { find: findLessonBoard, replace: replaceLessonBoard, modify: modifyLessonBoard, remove: deleteLessonBoard },
    loadSource: loadLessonSource,
    hasModel: hasDefaultModel,
};

export interface MakeBoardRequest extends LessonBoardKey {
    title: string;
    passage: unknown;
    kind: unknown;
    confusion?: unknown;
    /** F7: one line about what is on the screen. */
    screenNote?: unknown;
    /** F7: continue with the words only. */
    ignoreScreen?: unknown;
    /** F6: "Make a board anyway". */
    makeAnyway?: unknown;
    /** F8: replace the unfinished board. */
    replace?: unknown;
    language?: unknown;
    model?: unknown;
}

export interface CheckAnswerRequest extends LessonBoardKey {
    title: string;
    answer: unknown;
    model?: unknown;
}

export const isLanguage = (value: unknown): value is BoardLanguage => value === 'en' || value === 'vi';

export function optionalText(value: unknown, name: string, limit: number): string {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') throw new BadRequest(`${name} must be text`);
    const text = value.replace(/\s+/g, ' ').trim();
    if (Array.from(text).length > limit) throw new BadRequest(`${name} is at most ${limit} characters`);
    return text;
}

export const readProgress = (raw: unknown): StoredProgress => {
    const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<StoredProgress>;
    return {
        language: isLanguage(value.language) ? value.language : 'en',
        answers: Array.isArray(value.answers) ? value.answers : [],
        shown: value.shown === true,
        draft: typeof value.draft === 'string' ? value.draft : '',
        askDraft: typeof value.askDraft === 'string' ? value.askDraft : '',
        objections: readObjections(value.objections),
        stillDisagrees: value.stillDisagrees === true,
    };
};

/** The box is filled: the learner was right, or asked for the answer. */
export const isFilled = (progress: StoredProgress): boolean => progress.shown || progress.answers.some(answer => answer.verdict === 'right');

export const boardOf = (row: LessonBoardRow): WhiteboardBoard => boardSchema.parse(row.board);

const slotOf = (board: WhiteboardBoard) => board.parts.find(part => part.id === board.slotPartId);

export const revealOf = (board: WhiteboardBoard): AnswerReveal => {
    const slot = slotOf(board);
    return { title: board.answerTitle, idea: board.answerIdea, at: slot?.at ?? '', quote: slot?.quote ?? '' };
};

/** The learner sees the empty box as a question mark: its words, place and quote stay with the service. */
function viewOf(board: WhiteboardBoard): BoardView {
    return {
        shape: board.shape,
        question: board.question,
        parts: board.parts.map(({ id, title, note, source, at }) =>
            id === board.slotPartId ? { id, title: '?', note: '', source: 'lesson', at: '' } : { id, title, note, source, at }
        ),
        links: board.links.map(({ from, to, label }) => ({ from, to, label })),
        slotPartId: board.slotPartId,
    };
}

export const promptBoardOf = (board: WhiteboardBoard): PromptBoard => ({
    question: board.question,
    parts: board.parts.map(({ id, title, note, source, at }) => ({ id, title, note, source, at })),
    links: board.links.map(({ from, to, label }) => ({ from, to, label })),
    slotPartId: board.slotPartId,
    answerIdea: board.answerIdea,
    answerTitle: board.answerTitle,
    explain: board.explain,
});

/** The objections as the learner may see them: a correction can state the answer, so it waits for the box to be filled. */
export const objectionsFor = (objections: StoredObjection[], filled: boolean): StoredObjection[] =>
    filled ? objections : objections.map(objection => ({ ...objection, correction: '' }));

function snapshotOf(row: LessonBoardRow): BoardSnapshot {
    const board = boardOf(row);
    const progress = readProgress(row.progress);
    const filled = isFilled(progress);
    const items = row.learnerItems as Partial<SavedLearnerItems> | null;
    return {
        boardId: row.boardId,
        passage: row.passage as BoardPassage,
        kind: row.kind as BoardKind,
        confusion: row.confusion,
        language: progress.language,
        view: viewOf(board),
        learnerItems: items && items.format === 1 ? (items as SavedLearnerItems) : null,
        draft: progress.draft,
        answers: progress.answers,
        shown: progress.shown,
        answer: filled ? revealOf(board) : null,
        messages: readMessages(row.messages),
        askDraft: progress.askDraft,
        objections: objectionsFor(progress.objections, filled),
        doubted: progress.objections.some(objection => objection.verdict !== 'supported'),
        stillDisagrees: progress.stillDisagrees,
        step: row.step,
        updatedAt: row.updatedAt.toISOString(),
    };
}

/** The reply of a check that failed its own checks twice still has a verdict, which is all the app needs. */
function verdictOf(error: StructuredOutputError): AnswerVerdict | undefined {
    const json = extractJson(error.rawText);
    const parsed = json.ok ? answerCheckSchema.safeParse(json.value) : undefined;
    return parsed?.success ? parsed.data.verdict : undefined;
}

export function createLessonBoardService(deps: LessonBoardDeps = defaultDeps) {
    async function requireBoard(key: LessonBoardKey): Promise<LessonBoardRow> {
        const row = await deps.repo.find(key);
        if (!row) throw new NotFoundError('This lesson has no unfinished board');
        return row;
    }

    return {
        async overview(key: LessonBoardKey): Promise<BoardOverview> {
            const [source, row, providerReady] = await Promise.all([deps.loadSource(key.topicId), deps.repo.find(key), deps.hasModel()]);
            return {
                available: source !== null,
                sourceKind: source?.kind ?? null,
                providerReady,
                board: row ? snapshotOf(row) : null,
            };
        },

        /** Makes a board, or says where the question goes instead. Closing the request through `abortSignal` stops the provider. */
        async make(request: MakeBoardRequest, abortSignal?: AbortSignal): Promise<MakeOutcome> {
            const { userId, topicId, title } = request;
            const key = { userId, topicId };

            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Boards are not available for this lesson');

            const kind = parseBoardKind(request.kind);
            const passage = parsePassage(request.passage, source);
            const text = readPassage(source, passage);
            const language = request.language === undefined ? 'en' : request.language;
            if (!isLanguage(language)) throw new BadRequest('language must be "en" or "vi"');
            const confusion = optionalText(request.confusion, 'confusion', MAX_CONFUSION_LENGTH);
            const screenNote = optionalText(request.screenNote, 'screenNote', MAX_SCREEN_NOTE_LENGTH);
            const selection: ModelSelection | undefined = parseModelSelection(request.model);

            // F5: a term is answered in the lesson chat. No board, and no request to the provider.
            if (kind === 'term') return { outcome: 'chat', reason: 'term' };

            // F8: an unfinished board is kept unless the learner chose to replace it
            const existing = await deps.repo.find(key);
            if (existing && request.replace !== true) {
                throw new CodedError('This lesson has an unfinished board', 409, 'board_exists');
            }

            // what the learner says about the screen is one more thing they said about the difficulty
            const said = [confusion, screenNote ? `On the screen: ${screenNote}` : ''].filter(Boolean).join('\n');
            const context = { units: text.units, language };

            let board: WhiteboardBoard;
            try {
                const result = await deps.llm.generate(
                    'WHITEBOARD_BOARD',
                    boardPrompt({ title, kind: kindPromptOf(kind), language, excerpts: text.excerpts, confusion: said || undefined }),
                    {
                        system: BOARD_SYSTEM_PROMPT,
                        selection,
                        abortSignal,
                        // the Provider may bill every request: the one repair of `check` is the only repeat
                        maxRetries: 0,
                        check: data => boardCheck(context)(data as WhiteboardBoard),
                    }
                );
                board = verifyBoard(result.data as WhiteboardBoard, context).board;
            } catch (error) {
                // two boards that failed the checks: the question is answered in the chat
                if (error instanceof StructuredOutputError && !abortSignal?.aborted) return { outcome: 'chat', reason: 'failed_checks' };
                throw error;
            }
            if (abortSignal?.aborted) throw new BadRequest('The request was cancelled');

            if (board.better === 'chat' && request.makeAnyway !== true) return { outcome: 'chat', reason: 'better_chat' };
            if (board.needsScreen && !screenNote && request.ignoreScreen !== true) return { outcome: 'needs_screen' };

            const progress: StoredProgress = { language, answers: [], shown: false, draft: '', askDraft: '', objections: [], stillDisagrees: false };
            const row = await deps.repo.replace(key, {
                passage,
                kind,
                confusion,
                board,
                learnerItems: {},
                progress,
            });
            return { outcome: 'board', board: snapshotOf(row) };
        },

        /** Saves the learner's items, moved parts and typed draft. Nothing is sent to the provider. */
        async save(key: LessonBoardKey, body: unknown): Promise<{ updatedAt: string }> {
            const row = await requireBoard(key);
            const board = boardOf(row);
            const patch = parseBoardPatch(body, board.parts.map(part => part.id));

            if (patch.learnerItems === undefined && patch.draft === undefined && patch.askDraft === undefined && patch.stillDisagrees === undefined) {
                return { updatedAt: row.updatedAt.toISOString() };
            }

            // a draft is put into the progress as it is now: a check, a question, an objection or "Show the answer" may have changed it since the read
            const saved = await deps.repo.modify(key, row.boardId, current => {
                const change: LessonBoardChange = {};
                if (patch.learnerItems) change.learnerItems = patch.learnerItems;
                if (patch.draft !== undefined || patch.askDraft !== undefined || patch.stillDisagrees !== undefined) {
                    const now = readProgress(current.progress);
                    change.progress = {
                        ...now,
                        ...(patch.draft !== undefined ? { draft: patch.draft } : {}),
                        ...(patch.askDraft !== undefined ? { askDraft: patch.askDraft } : {}),
                        // only a learner who has objected can still disagree
                        ...(patch.stillDisagrees !== undefined ? { stillDisagrees: patch.stillDisagrees && now.objections.length > 0 } : {}),
                    };
                }
                return change;
            });
            if (!saved) throw new NotFoundError('This lesson has no unfinished board');
            return { updatedAt: saved.updatedAt.toISOString() };
        },

        /** Checks one typed answer: one request, or two when the reply fails its checks the first time. */
        async checkAnswer(request: CheckAnswerRequest, abortSignal?: AbortSignal): Promise<AnswerResult> {
            const { userId, topicId, title } = request;
            const key = { userId, topicId };
            if (typeof request.answer !== 'string') throw new BadRequest('answer must be text');
            if (Array.from(request.answer).length > LEARNER_ANSWER_MAX * 2) throw new BadRequest(`answer is at most ${LEARNER_ANSWER_MAX} characters`);
            const selection = parseModelSelection(request.model);

            const row = await requireBoard(key);
            const board = boardOf(row);
            const progress = readProgress(row.progress);
            if (isFilled(progress)) {
                throw new CodedError('The box is already filled', 409, 'already_answered');
            }

            const source = await deps.loadSource(topicId);
            if (!source) throw new BadRequest('Boards are not available for this lesson');
            const { excerpts } = readPassage(source, row.passage as BoardPassage);

            const learnerText = prepareLearnerAnswer(request.answer);
            // a tutor that agreed the board is wrong or too simple does not go on grading by the old board
            const accepted = progress.objections
                .filter(entry => entry.verdict !== 'supported' && entry.correction)
                .map(({ text, correction }) => ({ objection: text, correction }));
            const asked = answerCheckPrompt({
                title,
                language: progress.language,
                excerpts,
                board: promptBoardOf(board),
                previous: progress.answers.map(answer => answer.text),
                answer: learnerText,
                corrections: accepted,
            });

            // what the learner already knows of the board: a reply may reuse those words, but not the hidden idea's
            const slot = slotOf(board);
            const visibleText = [
                board.question,
                ...board.parts.filter(part => part.id !== board.slotPartId).map(part => `${part.title} ${part.note}`),
                ...board.links.map(link => link.label),
                ...accepted.map(entry => entry.objection),
            ].join(' ');
            const checkContext = {
                answerTitle: board.answerTitle,
                learnerText,
                // a correction can state the answer: a reply must not bring its words either
                answerIdea: [...board.answerIdea, ...accepted.map(entry => entry.correction)],
                visibleText,
                slotAt: slot?.at,
                // every earlier answer was not right: a right one fills the box and ends the tries
                tries: progress.answers.length,
            };
            let verdict: AnswerVerdict;
            let reply: string | null;
            try {
                const result = await deps.llm.generate('WHITEBOARD_ANSWER_CHECK', asked, {
                    system: ANSWER_CHECK_SYSTEM_PROMPT,
                    selection,
                    abortSignal,
                    maxRetries: 0,
                    check: data => checkAnswerCheck(answerCheckSchema.parse(data), checkContext),
                });
                ({ verdict, reply } = answerCheckSchema.parse(result.data));
            } catch (error) {
                // the second reply failed its checks too: the learner gets the verdict, and the app writes the pointer
                const found = error instanceof StructuredOutputError && !abortSignal?.aborted ? verdictOf(error) : undefined;
                if (!found) throw error;
                verdict = found;
                reply = null;
            }
            if (abortSignal?.aborted) throw new BadRequest('The request was cancelled');
            // a model that misbehaves twice still gives a verdict: it cannot fill the box for an answer of marks alone
            if (!saysSomething(learnerText)) verdict = 'not_yet';

            // an answer is kept with its verdict at once, added to the progress as it is now: the learner may have shown
            // the answer or saved a draft while the provider was working, and neither is undone
            const saved = await deps.repo.modify(key, row.boardId, current => {
                const now = readProgress(current.progress);
                const answers = [...now.answers, { text: learnerText, verdict, reply }];
                // the box is emptied only if it still holds what was checked
                const draft = prepareLearnerAnswer(now.draft) === learnerText ? '' : now.draft;
                return { progress: { ...now, answers, draft } };
            });
            if (!saved) throw new NotFoundError('This lesson has no unfinished board');
            const after = readProgress(saved.progress);

            return {
                verdict,
                reply,
                tries: after.answers.length,
                answer: verdict === 'right' || after.shown ? revealOf(board) : null,
                ...(verdict === 'right' || after.shown ? { objections: after.objections } : {}),
            };
        },

        /** "Show the answer" (F17): never waits for the provider, and marks the board "shown". */
        async reveal(key: LessonBoardKey): Promise<{ answer: AnswerReveal; objections: StoredObjection[] }> {
            const row = await requireBoard(key);
            const saved = await deps.repo.modify(key, row.boardId, current => {
                const now = readProgress(current.progress);
                return now.shown ? undefined : { progress: { ...now, shown: true } };
            });
            return { answer: revealOf(boardOf(row)), objections: readProgress((saved ?? row).progress).objections };
        },

        async remove(key: LessonBoardKey): Promise<void> {
            await deps.repo.remove(key);
        },
    };
}

export const lessonBoardService = createLessonBoardService();
