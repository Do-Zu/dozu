import { BadRequest } from '@/core/error';
import type { LearnerFacts } from './whiteboard.prompt';

/**
 * What a board keeps of the learner's questions and objections (docs/lesson-whiteboard.md, F19, "Saving"), and the
 * checks of what the web client sends with them. Questions stay with the board in `messages`; they never enter the
 * lesson chat. Everything is rebuilt from what is known: the table never holds a key the board did not write.
 */

export const MAX_QUESTION_LENGTH = 4000;
export const MAX_OBJECTION_LENGTH = 500;
export const MAX_ASK_DRAFT = 400;
export const MAX_NOTES = 10;
export const MAX_NOTE_LENGTH = 500;
/** A board keeps this many messages: a question and its answer are two. */
export const MAX_MESSAGES = 200;
export const MAX_OBJECTIONS = 20;

export interface StoredMessage {
    /** The learner's question has the id the web client made; the answer to it has the same id and `:a`. */
    id: string;
    role: 'user' | 'tutor';
    /** An answer keeps the lesson's places and `[general]`; the board's own marks became `lit` and `offersAnswer`. */
    text: string;
    /** On a question: the part the learner asked about. */
    partId?: string;
    /** On an answer: the parts it lit, in the order it mentioned them. */
    lit?: string[];
    /** On an answer: the learner asked outright for the answer, so "Show the answer" is offered beside it. */
    offersAnswer?: boolean;
    /** On an answer: the learner stopped it. */
    stopped?: boolean;
    /** When the request started, in milliseconds: messages are kept in the order the learner asked. */
    sentAt: number;
}

export type ObjectionVerdict = 'supported' | 'too_simple' | 'wrong';

export interface StoredObjection {
    id: string;
    text: string;
    verdict: ObjectionVerdict;
    /** `null` when the reply failed its checks twice: the web client writes a plain pointer instead. */
    reply: string | null;
    quote: string;
    at: string;
    /** What the board should say instead. It may state the answer, so it leaves the service only with the answer. */
    correction: string;
    /** The box was already filled when the learner objected. */
    afterAnswer: boolean;
    sentAt: number;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';

/** The stored messages that still have the shape this version writes; anything else is left out, never guessed at. */
export function readMessages(raw: unknown): StoredMessage[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry): StoredMessage[] => {
        if (!isObject(entry) || !isText(entry.id) || !isText(entry.text) || (entry.role !== 'user' && entry.role !== 'tutor')) return [];
        const message: StoredMessage = { id: entry.id, role: entry.role, text: entry.text, sentAt: typeof entry.sentAt === 'number' ? entry.sentAt : 0 };
        if (isText(entry.partId)) message.partId = entry.partId;
        if (Array.isArray(entry.lit)) message.lit = entry.lit.filter(isText);
        if (entry.offersAnswer === true) message.offersAnswer = true;
        if (entry.stopped === true) message.stopped = true;
        return [message];
    });
}

export function readObjections(raw: unknown): StoredObjection[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry): StoredObjection[] => {
        if (!isObject(entry) || !isText(entry.id) || !isText(entry.text)) return [];
        if (entry.verdict !== 'supported' && entry.verdict !== 'too_simple' && entry.verdict !== 'wrong') return [];
        return [
            {
                id: entry.id,
                text: entry.text,
                verdict: entry.verdict,
                reply: isText(entry.reply) ? entry.reply : null,
                quote: isText(entry.quote) ? entry.quote : '',
                at: isText(entry.at) ? entry.at : '',
                correction: isText(entry.correction) ? entry.correction : '',
                afterAnswer: entry.afterAnswer === true,
                sentAt: typeof entry.sentAt === 'number' ? entry.sentAt : 0,
            },
        ];
    });
}

/** Puts a question and its answer in the order the learner asked, once: a message with an id that is there is not added again. */
export function insertExchange(messages: StoredMessage[], exchange: StoredMessage[]): StoredMessage[] {
    const fresh = exchange.filter(message => !messages.some(kept => kept.id === message.id));
    if (fresh.length === 0) return messages;
    const first = fresh[0].sentAt;
    // after every pair that started earlier or at the same moment, before any that started later
    let at = messages.length;
    while (at > 0 && messages[at - 1].sentAt > first) at--;
    return [...messages.slice(0, at), ...fresh, ...messages.slice(at)].slice(-MAX_MESSAGES);
}

/** The one place of the web client's ids: short, and nothing that could be taken for anything else. */
export function parseRequestId(value: unknown): string {
    if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value)) throw new BadRequest('id must be 1 to 64 letters, digits, - or _');
    return value;
}

export function parseObjectionText(value: unknown): string {
    if (!isText(value)) throw new BadRequest('objection must be text');
    const text = value.replace(/\s+/g, ' ').trim();
    if (!text) throw new BadRequest('objection must not be empty');
    if (Array.from(text).length > MAX_OBJECTION_LENGTH) throw new BadRequest(`objection is at most ${MAX_OBJECTION_LENGTH} characters`);
    return text;
}

export interface AskRequestBody {
    id: string;
    question: string;
    partId?: string;
    facts: LearnerFacts;
}

/** The question and what the tutor is told with it: facts the app worked out, never a drawing or a picture (F13). */
export function parseAskBody(body: unknown, partIds: string[]): AskRequestBody {
    if (!isObject(body)) throw new BadRequest('The body must be an object');
    const id = parseRequestId(body.id);
    if (!isText(body.question)) throw new BadRequest('question must be text');
    const question = body.question.trim();
    if (!question) throw new BadRequest('A question is required');
    if (question.length > MAX_QUESTION_LENGTH) throw new BadRequest(`A question is at most ${MAX_QUESTION_LENGTH} characters`);

    const isPart = (value: unknown): value is string => isText(value) && partIds.includes(value);
    let partId: string | undefined;
    if (body.partId !== undefined && body.partId !== null) {
        if (!isPart(body.partId)) throw new BadRequest('partId is not a part of this board');
        partId = body.partId;
    }

    const raw = body.facts === undefined || body.facts === null ? {} : body.facts;
    if (!isObject(raw)) throw new BadRequest('facts must be an object');
    const facts: LearnerFacts = { circled: [], linked: [], notes: [] };

    if (raw.selectedPartId !== undefined && raw.selectedPartId !== null) {
        if (!isPart(raw.selectedPartId)) throw new BadRequest('facts.selectedPartId is not a part of this board');
        facts.selectedPartId = raw.selectedPartId;
    }
    if (partId && !facts.selectedPartId) facts.selectedPartId = partId;

    if (raw.circled !== undefined) {
        if (!Array.isArray(raw.circled) || raw.circled.length > partIds.length || !raw.circled.every(isPart)) {
            throw new BadRequest('facts.circled must be a list of parts of this board');
        }
        facts.circled = [...new Set(raw.circled as string[])];
    }

    if (raw.linked !== undefined) {
        const end = (value: unknown): value is string => isPart(value) || value === 'note';
        if (!Array.isArray(raw.linked) || raw.linked.length > 40) throw new BadRequest('facts.linked must be a list of pairs');
        for (const pair of raw.linked) {
            if (!Array.isArray(pair) || pair.length !== 2 || !end(pair[0]) || !end(pair[1])) {
                throw new BadRequest('facts.linked holds pairs of parts of this board, or "note"');
            }
            facts.linked.push([pair[0], pair[1]]);
        }
    }

    if (raw.notes !== undefined) {
        if (!Array.isArray(raw.notes) || raw.notes.length > MAX_NOTES) throw new BadRequest(`facts.notes holds at most ${MAX_NOTES} notes`);
        for (const note of raw.notes) {
            if (!isObject(note) || !isText(note.text)) throw new BadRequest('Each note needs text');
            if (Array.from(note.text).length > MAX_NOTE_LENGTH) throw new BadRequest(`A note is at most ${MAX_NOTE_LENGTH} characters`);
            if (note.near !== undefined && note.near !== null && !isPart(note.near)) throw new BadRequest('A note is near a part of this board');
            const text = note.text.replace(/\s+/g, ' ').trim();
            if (text) facts.notes.push({ text, near: isText(note.near) ? note.near : undefined });
        }
    }

    return { id, question, partId, facts };
}
