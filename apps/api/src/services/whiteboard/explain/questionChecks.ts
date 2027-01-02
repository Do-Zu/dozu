import { normalizeWords, type BoardLanguage } from '../boardChecks';
import { checkSpoken, languageProblems, saysWord, shareOfWordsIn } from './checks';
import type { StepQuestion } from './questionFormat';
import { MIN_PARTS, type Part, type ToldStep } from './questionParts';

/**
 * The checks in code of docs/whiteboard-step-questions.md, as pure functions with reasons. A question that fails one is left
 * out and the step is kept; nothing here can cause a redo or a stop. Each reason has a code (to count what was left out and why,
 * with no lesson text) and a detail (for the person who reads a test).
 */

export type ReasonCode =
    | 'empty-field'
    | 'too-few-parts'
    | 'answer-not-on-board'
    | 'names-an-id'
    | 'wrong-language'
    | 'not-spoken'
    | 'names-the-answer'
    | 'help-not-told'
    | 'help-is-the-answer';

export interface Reason {
    code: ReasonCode;
    detail: string;
}

export interface QuestionContext {
    /** The steps told up to the step this question closes, the last one being that step. */
    steps: ToldStep[];
    /** The parts on the board at the end of that step. */
    parts: Part[];
    language: BoardLanguage;
}

const blank = (text: string) => !text.trim();

/**
 * An id that is not an ordinary word: it has a digit, an underscore, a hyphen or a capital inside it ("cell2", "red_cell", "stakeA").
 * An id that is a plain word ("plates") is a name too, and saying it is saying the name; that is for the check of the answer's name.
 */
export const isTechnicalId = (id: string) => /[0-9_-]/.test(id) || /[a-z][A-Z]/.test(id);

const tokens = (text: string) => text.split(/[^A-Za-z0-9_-]+/).filter(Boolean);

/** The ids of the board that a text says as they are written. */
export function idsSaid(text: string, parts: Part[]): string[] {
    const said = new Set(tokens(text));
    return parts.filter(part => isTechnicalId(part.id) && said.has(part.id)).map(part => part.id);
}

/** The sentence a help points at, or undefined when it names a step or a sentence that has not been told. */
export function helpSentence(help: StepQuestion['help'], steps: ToldStep[]): string | undefined {
    if (help.step < 1 || help.step > steps.length) return undefined;
    return steps[help.step - 1].sentences[help.sentence - 1]?.say;
}

export function checkQuestion(question: StepQuestion, context: QuestionContext): Reason[] {
    const { steps, parts, language } = context;
    const reasons: Reason[] = [];
    const add = (code: ReasonCode, detail: string) => void reasons.push({ code, detail });

    if (blank(question.ask) || blank(question.why) || blank(question.answer)) add('empty-field', 'The question, its answer or its reason is empty.');
    if (parts.length < MIN_PARTS) add('too-few-parts', `Only ${parts.length} parts can be tapped; at least ${MIN_PARTS} are needed.`);
    const answer = parts.find(part => part.id === question.answer);
    if (!answer) add('answer-not-on-board', `The answer "${question.answer}" is not a part on the board at the end of the step (${parts.map(part => part.id).join(', ') || 'none'}).`);

    for (const [field, text] of [['question', question.ask], ['reason', question.why]] as const) {
        const ids = idsSaid(text, parts);
        if (ids.length > 0) add('names-an-id', `The ${field} says the id ${ids.map(id => `"${id}"`).join(', ')}, which is not a name.`);
    }
    const lang = languageProblems(`${question.ask} ${question.why}`, language, 'question');
    if (lang.length > 0) add('wrong-language', lang[0]);
    const spoken = [...checkSpoken(question.ask, 'The question'), ...checkSpoken(question.why, 'The reason')];
    if (spoken.length > 0) add('not-spoken', spoken[0]);

    if (answer && !blank(answer.name) && saysWord(answer.name, question.ask)) add('names-the-answer', `The question says the name of its answer, "${answer.name}".`);

    const told = helpSentence(question.help, steps);
    if (told === undefined) add('help-not-told', `The help points at sentence ${question.help.sentence} of step ${question.help.step}, which has not been told (${steps.length} steps are told).`);
    else if (isTheAnswer(told, question.why)) add('help-is-the-answer', 'The sentence told again is the reason of the question, word for word.');

    return reasons;
}

/** The sentence is the reason itself: the same words, or one holds the other whole (and is not a couple of words). */
function isTheAnswer(sentence: string, why: string): boolean {
    const a = normalizeWords(sentence);
    const b = normalizeWords(why);
    if (!a || !b) return false;
    if (a === b) return true;
    const long = a.split(' ').length >= 4 && b.split(' ').length >= 4;
    return long && (a.includes(b) || b.includes(a) || (shareOfWordsIn(sentence, why) === 1 && shareOfWordsIn(why, sentence) === 1));
}
