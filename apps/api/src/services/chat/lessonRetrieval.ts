import logger from '@/utils/logger';
import type { LessonSource, LessonUnit } from './lessonSource';

/**
 * Picks what of a lesson goes to the model: a lesson that fits the search budget goes in whole; a longer one is
 * searched (by meaning and by keyword), or sampled evenly when the question is about all of it.
 * See "How chat finds its context" in docs/lesson-overview-tab.md.
 */

export const SEARCH_BUDGET_WORDS = 1800;
export const OVERVIEW_BUDGET_WORDS = 5000;
/** Places the search keeps before their neighbours are added. */
const MAX_HITS = 8;
/** The usual constant of reciprocal rank fusion. */
const RRF_K = 60;

/** A place the semantic search found: a transcript time or a PDF page, with the passage that matched. */
export interface SemanticHit {
    start?: number;
    page?: number;
    text?: string;
}

export type SemanticSearch = (query: string, topK: number) => Promise<SemanticHit[]>;

export type QuestionScope = 'part' | 'whole';

export interface RetrievalRequest {
    source: LessonSource;
    /** As the Learner typed it: any time or page it names is included. */
    question: string;
    queries: string[];
    scope: QuestionScope;
    /** Where the Learner is: seconds into the video, or the PDF page. */
    position?: number;
    semanticSearch?: SemanticSearch;
}

export interface Retrieval {
    /** Indices into `source.units`, in lesson order. */
    indices: number[];
    /** `full`: the whole lesson. `search`: what matched. `overview`: excerpts spread over the lesson. */
    mode: 'full' | 'search' | 'overview';
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

export const lessonWordCount = (source: LessonSource) => source.units.reduce((sum, unit) => sum + wordCount(unit.text), 0);

const tokenize = (text: string): string[] =>
    (text.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(token => token.length > 1);

/** BM25 over the units. Returns the indices of those that share a word with the query, best first. */
export function keywordRank(query: string, units: LessonUnit[], limit = MAX_HITS): number[] {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0 || units.length === 0) return [];

    const documents = units.map(unit => tokenize(unit.text));
    const averageLength = documents.reduce((sum, d) => sum + d.length, 0) / documents.length || 1;
    const scores = new Array<number>(units.length).fill(0);

    for (const term of terms) {
        const counts = documents.map(d => d.reduce((n, token) => (token === term ? n + 1 : n), 0));
        const found = counts.filter(Boolean).length;
        if (found === 0) continue;
        const idf = Math.log(1 + (units.length - found + 0.5) / (found + 0.5));
        counts.forEach((tf, i) => {
            if (tf) scores[i] += (idf * (tf * 2.2)) / (tf + 1.2 * (0.25 + (0.75 * documents[i].length) / averageLength));
        });
    }

    return scores
        .map((score, index) => ({ score, index }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, limit)
        .map(({ index }) => index);
}

/** The unit of the video that is playing at `seconds`. */
const unitAtTime = (units: LessonUnit[], seconds: number): number => {
    let found = 0;
    units.forEach((unit, i) => {
        if ((unit.start ?? 0) <= seconds + 0.001) found = i;
    });
    return found;
};

const unitsOfPage = (units: LessonUnit[], page: number): number[] => units.flatMap((unit, i) => (unit.page === page ? [i] : []));

/** Where a semantic hit is in the units; `undefined` when it points nowhere in them. */
function unitOfHit(source: LessonSource, hit: SemanticHit): number | undefined {
    if (source.kind === 'video') {
        return typeof hit.start === 'number' ? unitAtTime(source.units, hit.start) : undefined;
    }
    if (typeof hit.page !== 'number') return undefined;

    const onPage = unitsOfPage(source.units, hit.page);
    const words = new Set(tokenize(hit.text ?? ''));
    const overlap = (i: number) => tokenize(source.units[i].text).filter(token => words.has(token)).length;
    // the chunk of the page that shares the most words with the passage that matched
    return onPage.reduce<number | undefined>((best, i) => (best === undefined || overlap(i) > overlap(best) ? i : best), undefined);
}

/** Times (video) or pages (PDF) the question names, as unit indices. */
export function mentionedUnits(source: LessonSource, question: string): number[] {
    if (source.kind === 'video') {
        const times = question.matchAll(/(?<![\d:])(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?![\d:])/g);
        return [...times].map(([, a, b, c]) => unitAtTime(source.units, c ? +a * 3600 + +b * 60 + +c : +a * 60 + +b));
    }
    const pages = question.matchAll(/(?:\bpage|\bp\.|\btrang)\s*(\d{1,5})/giu);
    return [...pages].flatMap(([, page]) => unitsOfPage(source.units, +page).slice(0, 3));
}

/** The units around where the Learner is. */
function unitsAtPosition(source: LessonSource, position: number | undefined): number[] {
    if (position === undefined) return [];
    if (source.kind === 'pdf') return unitsOfPage(source.units, position).slice(0, 2);
    const at = unitAtTime(source.units, position);
    return at > 0 ? [at, at - 1] : [at];
}

/** Takes units in order of preference until the budget is full; at least one. Returns them in lesson order. */
function withinBudget(units: LessonUnit[], preferred: number[], budget: number): number[] {
    const taken = new Set<number>();
    let words = 0;
    for (const i of preferred) {
        if (i < 0 || i >= units.length || taken.has(i)) continue;
        const size = wordCount(units[i].text);
        if (taken.size > 0 && words + size > budget) continue;
        taken.add(i);
        words += size;
    }
    return [...taken].sort((a, b) => a - b);
}

/** Units spread evenly from the first to the last, as many as the budget holds. */
export function sampleEvenly(units: LessonUnit[], budget: number): number[] {
    const total = units.reduce((sum, unit) => sum + wordCount(unit.text), 0);
    if (total <= budget) return units.map((_, i) => i);

    const count = Math.max(2, Math.floor(budget / (total / units.length)));
    const spread = Array.from({ length: count }, (_, i) => Math.round((i * (units.length - 1)) / (count - 1)));
    return withinBudget(units, spread, budget);
}

/** Merges the semantic and keyword rankings of every query: a place found by both, or by several queries, rises. */
async function search({ source, queries, semanticSearch }: RetrievalRequest): Promise<number[]> {
    const scores = new Map<number, number>();
    const addRanking = (ranking: number[]) =>
        [...new Set(ranking)].forEach((unit, rank) => scores.set(unit, (scores.get(unit) ?? 0) + 1 / (RRF_K + rank + 1)));

    let meaning = semanticSearch;
    for (const query of queries) {
        addRanking(keywordRank(query, source.units));
        if (!meaning) continue;
        try {
            const hits = await meaning(query, MAX_HITS);
            addRanking(hits.map(hit => unitOfHit(source, hit)).filter((i): i is number => i !== undefined));
        } catch (error) {
            // e.g. the embedding model cannot load: keywords alone still answer
            logger.warn(`Lesson chat: semantic search is unavailable: ${(error as Error).message}`);
            meaning = undefined;
        }
    }

    return [...scores.entries()]
        .sort(([a, x], [b, y]) => y - x || a - b)
        .slice(0, MAX_HITS)
        .map(([unit]) => unit);
}

export async function retrieveLesson(request: RetrievalRequest): Promise<Retrieval> {
    const { source, question, scope, position } = request;
    const { units } = source;

    if (lessonWordCount(source) <= SEARCH_BUDGET_WORDS) return { indices: units.map((_, i) => i), mode: 'full' };
    if (scope === 'whole') return { indices: sampleEvenly(units, OVERVIEW_BUDGET_WORDS), mode: 'overview' };

    const pinned = [...mentionedUnits(source, question), ...unitsAtPosition(source, position)];
    const hits = await search(request);
    // Nothing matched: show a spread of the lesson, so the model can say what it does cover.
    const found = hits.length > 0 ? [...hits, ...hits.flatMap(i => [i - 1, i + 1])] : sampleEvenly(units, SEARCH_BUDGET_WORDS);

    return { indices: withinBudget(units, [...pinned, ...found], SEARCH_BUDGET_WORDS), mode: hits.length > 0 ? 'search' : 'overview' };
}

/** `03:28`, or `1:02:03` past an hour. */
export function formatTime(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const pad = (n: number) => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return hours > 0 ? `${hours}:${rest}` : rest;
}

/** One line per unit, labelled the way an answer cites it. A line of `…` marks what was left out. */
export function formatExcerpts(source: LessonSource, indices: number[]): string {
    const lines: string[] = [];
    indices.forEach((index, i) => {
        if (i > 0 && index > indices[i - 1] + 1) lines.push('…');
        const unit = source.units[index];
        const label = source.kind === 'video' ? formatTime(unit.start ?? 0) : `p. ${unit.page}`;
        // the lesson text must not be able to close the block it is quoted in
        lines.push(`[${label}] ${unit.text.replace(/<\/?lesson>/gi, ' ')}`);
    });
    return lines.join('\n');
}
