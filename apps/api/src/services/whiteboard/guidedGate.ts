import type { GuidedRunRecord } from './guidedCaseRun';
import type { GuidedStep } from './guidedFormat';

/**
 * The tools of the quality test of guided sessions (docs/whiteboard-guided-session.md, "Quality test"): packets for the
 * blind readers, with the choices shuffled and the position of the right one varied, and the count of what they
 * answered. Pure, so the counting is tested before any reader exists.
 */

/** A small seeded random generator, so a packet can be made again exactly. */
function random(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffled<T>(list: T[], next: () => number): T[] {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

const LETTERS = ['A', 'B', 'C'] as const;
type Letter = (typeof LETTERS)[number];

/** The three choices in a new order, with the right one at `position`. */
function arrange(step: GuidedStep, position: number, next: () => number) {
    const right = step.quiz.choices.find(choice => choice.right)!;
    const wrong = shuffled(
        step.quiz.choices.filter(choice => !choice.right),
        next
    );
    const choices = [...wrong];
    choices.splice(position, 0, right);
    return choices;
}

export interface QuizItem {
    id: string;
    question: string;
    choices: string[];
}

export interface QuizKey {
    [id: string]: { session: string; step: number; right: Letter };
}

/**
 * Every quiz of every session as the reader who sees only the quizzes gets it: the question and three choices, no
 * explanation, no passage, no reason, and no hint of which is right. The quizzes are mixed across sessions, and the
 * right choice stands at each position equally often (to within one).
 */
export function buildQuizPacket(records: GuidedRunRecord[], seed: number): { items: QuizItem[]; key: QuizKey } {
    const next = random(seed);
    const quizzes = records.flatMap(record => record.steps.map(({ step }, index) => ({ session: record.id, step: index, quiz: step })));
    const order = shuffled(quizzes, next);
    const positions = shuffled(
        order.map((_, i) => i % 3),
        next
    );

    const items: QuizItem[] = [];
    const key: QuizKey = {};
    order.forEach((entry, i) => {
        const id = `q${String(i + 1).padStart(3, '0')}`;
        const choices = arrange(entry.quiz, positions[i], next);
        items.push({ id, question: entry.quiz.quiz.question, choices: choices.map(choice => choice.text) });
        key[id] = { session: entry.session, step: entry.step, right: LETTERS[choices.findIndex(choice => choice.right)] };
    });
    return { items, key };
}

/** How many a reader got right. A missing or invalid answer counts as wrong. */
export function scoreQuizReader(key: QuizKey, answers: Record<string, string>): { right: number; total: number; share: number } {
    const ids = Object.keys(key);
    const right = ids.filter(id => String(answers[id] ?? '').trim().toUpperCase() === key[id].right).length;
    return { right, total: ids.length, share: ids.length === 0 ? 0 : right / ids.length };
}

/** One session as a reader of rules 1 to 3 gets it: the passage, the hidden answer, and every step as the learner would get it. */
export function buildSessionPacket(record: GuidedRunRecord, passage: string, seed: number): string {
    const next = random(seed);
    const final = record.final;
    const lines: string[] = [
        `# Session ${record.id} (${record.lang === 'vi' ? 'Vietnamese' : 'English'}, ${record.format === 'video' ? 'video lesson' : 'PDF lesson'})`,
        '',
        '## The lesson passage (the only truth)',
        passage,
        '',
        '## The final question (the learner answers it in their own words at the end of the session)',
        final?.question ?? '(none)',
        'HIDDEN from the learner until they answer:',
        `- The answer idea: ${final?.answerIdea.join(' / ') ?? ''}`,
        `- The short text of the answer: ${final?.answerTitle ?? ''}`,
        `- The lesson line behind it: [${final?.at ?? ''}] ${final?.quote ?? ''}`,
    ];

    record.steps.forEach(({ step }, index) => {
        const choices = arrange(step, Math.floor(next() * 3), next);
        const marked = LETTERS[choices.findIndex(choice => choice.right)];
        const part = step.part;
        lines.push(
            '',
            `## Step ${index} (what the learner sees and hears)`,
            `Board part "${part.title}"${part.note ? ` (${part.note})` : ''}: ${part.source === 'lesson' ? `from the lesson at ${part.at}: "${part.quote}"` : 'Added by AI'}`,
            ...step.links.map(link => `Link: ${link.from} -> ${link.to} "${link.label}"`),
            `Tutor says (read aloud): ${step.explanation}`,
            `Quiz question (read aloud): ${step.quiz.question}`,
            ...choices.map((choice, i) => `  ${LETTERS[i]}. ${choice.text}\n     reason shown if picked: ${choice.why}`),
            `Marked right by the app: ${marked}`
        );
    });
    return lines.join('\n');
}

/** What one reader wrote for one session. Steps are numbered from 0, as in the packet. */
export interface ReaderSession {
    id: string;
    serious: boolean;
    /** Quizzes where a choice the app marks wrong is in fact right, or the marked one is not right. */
    wrongMarkedRight: number[];
    /** Steps that give away the final answer. */
    givesAway: number[];
    reasons?: string[];
}

const same = (a: number[], b: number[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** A third reader reads a session when the first two do not say the same about it. */
export function needsThirdReader(a: ReaderSession, b: ReaderSession): boolean {
    return a.serious !== b.serious || !same(a.wrongMarkedRight, b.wrongMarkedRight) || !same(a.givesAway, b.givesAway);
}

export interface GateResult {
    rule1: { passed: boolean; flagged: Array<{ session: string; step: number }> };
    rule2: { passed: boolean; flagged: Array<{ session: string; step: number }> };
    rule3: { passed: boolean; clean: number; needed: number; serious: string[] };
}

const majority = (votes: boolean[]) => votes.filter(Boolean).length * 2 > votes.length;

/**
 * Rules 1 to 3 from what the readers wrote. `readers` holds one list per reader; a third reader's list has only the
 * sessions the first two split on. For each session and each step, a flag counts when more than half of the readers
 * of that session made it. A session has a serious fault when a majority says so, or when a flag counts for it.
 */
export function gateResult(readers: ReaderSession[][], sessions: string[], needed: number): GateResult {
    const flagged1: GateResult['rule1']['flagged'] = [];
    const flagged2: GateResult['rule2']['flagged'] = [];
    const serious: string[] = [];

    for (const session of sessions) {
        const reads = readers.flatMap(list => list.filter(read => read.id === session));
        if (reads.length === 0) throw new Error(`No reader read session ${session}.`);

        const steps = new Set([...reads.flatMap(read => read.wrongMarkedRight), ...reads.flatMap(read => read.givesAway)]);
        let flagged = false;
        for (const step of [...steps].sort((a, b) => a - b)) {
            if (majority(reads.map(read => read.wrongMarkedRight.includes(step)))) {
                flagged1.push({ session, step });
                flagged = true;
            }
            if (majority(reads.map(read => read.givesAway.includes(step)))) {
                flagged2.push({ session, step });
                flagged = true;
            }
        }
        const effective = reads.map(read => read.serious || read.wrongMarkedRight.length > 0 || read.givesAway.length > 0);
        if (flagged || majority(effective)) serious.push(session);
    }

    const clean = sessions.length - serious.length;
    return {
        rule1: { passed: flagged1.length === 0, flagged: flagged1 },
        rule2: { passed: flagged2.length === 0, flagged: flagged2 },
        rule3: { passed: clean >= needed, clean, needed, serious },
    };
}
