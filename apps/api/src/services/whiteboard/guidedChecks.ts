import type { LessonUnit } from '@/services/chat/lessonSource';
import { createAnswerGuard } from './answerGuard';
import { checkTextLanguage, findQuote, normalizeForQuote, normalizeWords, parsePlace, placeKey, type BoardLanguage } from './boardChecks';
import type { GuidedFinal, GuidedStep } from './guidedFormat';
import { MIN_LINE_QUOTE, type SecretBox } from './objectionChecks';

/**
 * The checks of one step of a guided session, and of its final object, before the learner sees them
 * (docs/whiteboard-guided-session.md, "How it works"). All pure. Each returns the problems it found, written so that
 * the model can fix them when they are sent back. A part whose quote is not in the lesson is not a problem: it is
 * relabelled "Added by AI", as on a board.
 */

export interface GuidedCheckContext {
    /** The lesson text the session is made from: the passage and the lines around it. */
    units: LessonUnit[];
    /** The language the session was asked for. */
    language: BoardLanguage;
}

/** What the checks of a step know of the session so far. */
export interface GuidedProgress {
    final: GuidedFinal;
    /** The steps already checked and shown, with their parts as they were relabelled. */
    earlier: GuidedStep[];
}

const QUIZ_CHOICES = 3;
const blank = (text: string) => !text.trim();
const wordCount = (text: string) => (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;

const secretOf = (final: GuidedFinal): SecretBox => ({ answerTitle: final.answerTitle, at: final.at, quote: final.quote });

/** Whether a text states the words of the final answer or the whole line that holds it. */
function statesAnswer(text: string, secret: SecretBox): boolean {
    const guard = createAnswerGuard(secret);
    return guard.push(text) === null || guard.end(false) === null;
}

function checkShape(step: GuidedStep): string[] {
    const problems: string[] = [];
    const { part, quiz } = step;

    if (blank(step.explanation)) problems.push('The explanation is empty. Explain the step in a few sentences.');
    if (blank(part.title)) problems.push('The part has no title.');
    if (/\s/.test(part.id.trim()) || !part.id.trim()) problems.push(`The part id "${part.id}" must be one short word without spaces.`);
    if (part.source === 'lesson' && (blank(part.at) || blank(part.quote))) {
        problems.push('The part says it is from the lesson but has no place or quote. Give the time or page and the exact words, or make it source "added".');
    }

    if (blank(quiz.question)) problems.push('The quiz question is empty.');
    if (quiz.choices.length !== QUIZ_CHOICES) problems.push(`The quiz has ${quiz.choices.length} choices. It needs exactly ${QUIZ_CHOICES} choices.`);

    const right = quiz.choices.filter(choice => choice.right).length;
    if (right === 0) problems.push('The quiz has no right choice. Exactly one choice is right.');
    if (right > 1) problems.push(`The quiz has ${right} right choices. Exactly one choice is right.`);

    const texts = quiz.choices.map(choice => normalizeWords(choice.text));
    if (quiz.choices.some(choice => blank(choice.text))) problems.push('A choice of the quiz is empty.');
    if (new Set(texts).size !== texts.length) problems.push('Two choices of the quiz are the same. The three choices must be different.');
    quiz.choices.forEach((choice, i) => {
        if (!choice.right && blank(choice.why)) problems.push(`Wrong choice ${i + 1} has no why. Say why it is wrong, for the learner.`);
    });

    return problems;
}

/** A right choice that stands out by its length is found without reading the lesson. */
function checkChoiceLengths(step: GuidedStep): string[] {
    const right = step.quiz.choices.find(choice => choice.right);
    const wrong = step.quiz.choices.filter(choice => !choice.right).map(choice => wordCount(choice.text));
    if (!right || wrong.length === 0) return [];
    const rightWords = wordCount(right.text);
    const longestWrong = Math.max(...wrong);
    if (rightWords >= longestWrong + 3 && rightWords > longestWrong * 1.3) {
        return [`The right choice has ${rightWords} words and the longest wrong one ${longestWrong}. The right choice is longer than the others, which gives it away. Give the three choices about the same length and wording.`];
    }
    return [];
}

function checkLinks(step: GuidedStep, earlier: GuidedStep[]): string[] {
    const problems: string[] = [];
    const ids = new Set(earlier.map(before => before.part.id));
    if (ids.has(step.part.id)) problems.push(`Two parts have the same id "${step.part.id}". Give every part its own id.`);
    ids.add(step.part.id);
    for (const { from, to } of step.links) {
        for (const end of [from, to]) {
            if (!ids.has(end)) problems.push(`A link joins "${from}" and "${to}", but there is no part "${end}". A link goes to this step's part or a part of an earlier step.`);
        }
    }
    return problems;
}

const LANGUAGE_TEXT = (step: GuidedStep) =>
    [step.explanation, step.quiz.question, ...step.quiz.choices.flatMap(choice => [choice.text, choice.why]), step.part.note].join(' ');

/** Lesson order: a part from the lesson does not come before the one the learner saw last, and is not at the line of the final answer. */
function checkOrder(step: GuidedStep, earlier: GuidedStep[], final: GuidedFinal): string[] {
    const problems: string[] = [];
    const key = placeKey(step.part);
    const before = [...earlier].reverse().find(candidate => placeKey(candidate.part));
    const beforeKey = before && placeKey(before.part);
    if (key && before && beforeKey && key.kind === beforeKey.kind && key.value < beforeKey.value) {
        problems.push(
            `Part "${step.part.id}" (${step.part.at}) comes after part "${before.part.id}" (${before.part.at}), but the lesson says it first. Give the steps in the order of the lesson.`
        );
    }

    const finalPlace = parsePlace(final.at);
    const partPlace = step.part.source === 'lesson' ? parsePlace(step.part.at) : null;
    const sameTime = finalPlace && partPlace && 'seconds' in finalPlace && 'seconds' in partPlace && finalPlace.seconds === partPlace.seconds;
    const partQuote = normalizeForQuote(step.part.quote);
    const inLine = partQuote.length >= MIN_LINE_QUOTE && normalizeForQuote(final.quote).includes(partQuote);
    if (step.part.source === 'lesson' && (sameTime || inLine)) {
        problems.push(`Part "${step.part.id}" points at the line that holds the final answer. Use a part from another line, and teach the way up to that line.`);
    }
    return problems;
}

function checkAnswerHidden(step: GuidedStep, final: GuidedFinal): string[] {
    const secret = secretOf(final);
    const where: Array<[string, string]> = [
        ['explanation', step.explanation],
        ['part', `${step.part.title} ${step.part.note}`],
        ...step.links.map((link): [string, string] => ['link', link.label]),
        ['quiz', step.quiz.question],
        ...step.quiz.choices.map((choice): [string, string] => ['quiz', `${choice.text}`]),
        ...step.quiz.choices.map((choice): [string, string] => ['quiz', `${choice.why}`]),
    ];
    const found = new Set(where.filter(([, text]) => statesAnswer(text, secret)).map(([name]) => name));
    return [...found].map(
        name => `The ${name} states the final answer. The final answer is secret until the learner writes it: teach what leads to it without using its words or its line.`
    );
}

/** A symbol that a voice reads out, or markdown. */
const SYMBOLS = /[*#_~|<>=+^{}\\]|->|=>|[→←⇒≈≠×÷√∑]|`/u;
/** Pointing at a picture or the screen, which a listener cannot see. */
const POINTING =
    /\bas (?:shown|seen|illustrated)\b|\b(?:in|on) (?:the|this) (?:picture|diagram|image|figure|screen|slide|chart|board)\b|\bthis one\b|\bthe diagram\b|\blook at (?:the|this) (?:picture|diagram|figure)\b|như hình|trong hình|hình (?:trên|dưới|bên)|trên màn hình|như (?:đã )?(?:thấy|chỉ ra) (?:ở )?(?:trên|đây)|sơ đồ (?:trên|dưới)/iu;

function checkSpoken(step: GuidedStep): string[] {
    const problems: string[] = [];
    const heard = [step.explanation, step.quiz.question, ...step.quiz.choices.filter(choice => !choice.right).map(choice => choice.why)].join(' ');
    const symbol = SYMBOLS.exec(heard);
    if (symbol) problems.push(`The text uses a symbol or markdown ("${symbol[0]}") that a voice reads badly. Write it in words, as it would be said aloud.`);
    if (POINTING.test(heard)) problems.push('The text points at a picture or the screen ("as shown", "this one"). A listener sees nothing: say what each thing is.');
    return problems;
}

export function checkStep(step: GuidedStep, progress: GuidedProgress, context: GuidedCheckContext): { problems: string[]; step: GuidedStep } {
    const { final, earlier } = progress;
    const relabelled: GuidedStep =
        step.part.source === 'lesson' && findQuote(step.part.quote, step.part.at, context.units) !== 'at'
            ? { ...step, part: { ...step.part, source: 'added', at: '', quote: '' } }
            : step;

    const problems = [
        ...checkShape(step),
        ...checkChoiceLengths(step),
        ...checkLinks(step, earlier),
        ...checkOrder(relabelled, earlier, final),
        ...checkTextLanguage(LANGUAGE_TEXT(step), context.language, 'step'),
        ...checkAnswerHidden(step, final),
        ...checkSpoken(step),
    ];
    return { problems, step: relabelled };
}

/** The checks of the first object: its quote is in the lesson at its place, its question does not state its answer, and it is in the language asked. */
export function checkFinal(final: GuidedFinal, context: GuidedCheckContext): string[] {
    const problems: string[] = [];
    if (blank(final.question)) problems.push('The final question is empty.');
    const points = final.answerIdea.filter(point => point.trim());
    if (points.length < 1 || points.length > 2 || points.length !== final.answerIdea.length) {
        problems.push('The idea a right answer must contain needs one or two short points, none of them empty.');
    }
    if (blank(final.answerTitle)) problems.push('The final answer has no short title. Give a title of one to four words.');

    if (blank(final.quote)) {
        problems.push('The final answer has no quote from the lesson. Give the exact words that make it true, with their time or page.');
    } else {
        const match = findQuote(final.quote, final.at, context.units);
        if (match === 'none') problems.push(`The quote behind the final answer ("${final.quote}") is not in the lesson text. Copy the exact words.`);
        if (match === 'elsewhere') problems.push(`The quote behind the final answer is in the lesson, but not at "${final.at}". Give the time or page of the line that has it.`);
    }

    if (!blank(final.answerTitle) && statesAnswer(final.question, secretOf(final))) {
        problems.push('The final question states its own answer. Ask without naming the answer.');
    }
    problems.push(...checkTextLanguage([final.question, ...final.answerIdea].join(' '), context.language, 'final question'));
    return problems;
}
