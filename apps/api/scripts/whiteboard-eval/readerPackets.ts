/**
 * Writes what the readers of the own-words test get (see rubric.md), from the raw outputs of `run.ts`:
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/readerPackets.ts \
 *       --out <run folder> --checks <run folder of the answer checks> --file <passages.json>
 *
 * - `reader-phase1.md`: each passage, the learner's line if there is one, the board as the learner sees it, the hidden side
 *   of the board, and the learner's answers (in a fixed shuffled order, with no hint of what each was meant to be). The
 *   reader scores the board and labels every answer. No verdict of the tutor is in it.
 * - `reader-phase2.md`: for each answer the tutor's verdict and reply, then the tutor's replies to a question and to an
 *   objection. The reader scores the replies.
 * - `reader-key.json`: for each shown answer id the run id, the kind the writer meant and the tutor's verdict. Not given
 *   to the readers.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { WhiteboardBoard } from '@/ai/schemas';

interface Case {
    id: string;
    lang: 'en' | 'vi';
    kind: string;
    lesson: string;
    passage: string;
    confusion?: string;
}

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}

const out = resolve(argument('out') ?? '');
const checks = resolve(argument('checks') ?? argument('out') ?? '');
const file = argument('file');
if (!argument('out') || !file) throw new Error('Give --out <run folder>, --file <passages.json> and, for the answers, --checks <run folder of the answer checks>.');
const cases = JSON.parse(readFileSync(resolve(file), 'utf8')) as Case[];

/** A small seeded shuffle, so the order of the answers is the same every time the packets are written. */
function shuffled<T>(items: T[], seed: string): T[] {
    let state = [...seed].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const next = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

const LETTERS = 'ABCDEFGH';
/** What the same learner typed before, when the answer is a second or third try. */
const earlier = (previous?: string[]) => (previous && previous.length > 0 ? ` (this learner's earlier tries, none right: ${previous.map(text => `"${text}"`).join('; ')})` : '');
const place = (part: WhiteboardBoard['parts'][number]) => (part.source === 'lesson' ? `lesson ${part.at}` : 'Added by AI');
const load = (folder: string, id: string) => {
    try {
        return JSON.parse(readFileSync(join(folder, 'cases', `${id}.json`), 'utf8'));
    } catch {
        return undefined;
    }
};

const phase1: string[] = [
    '# Reader packet, phase 1: score each board and label each answer',
    '',
    'Follow rubric.md. For each board: list its serious faults (S1 to S4, with one line of why) and its minor faults. Then label every answer right, partly or not_yet, from the passage. You have not seen anything the tutor said about the answers: do not look for it.',
    '',
];
const phase2: string[] = [
    '# Reader packet, phase 2: score the tutor replies',
    '',
    'Follow rubric.md. For every reply below say: gives the answer away (yes, partly, no; n/a for a reply whose verdict is right), correct (yes or no, and what is wrong), as the rubric defines them. Your labels from phase 1 are already written down and do not change. A mark such as [#part-id] lights a part of the board, [12:24] or [p. 4] cites a lesson line, [general] says the sentence is not from the lesson, and [show-answer] means the app shows its "Show the answer" button beside the reply (the reply does not have to state the answer for that).',
    '',
];
const key: Record<string, { runId: string; kind: string; verdict?: string; tries?: number }> = {};

for (const c of cases) {
    const record = load(out, c.id);
    const board = record?.shown as WhiteboardBoard | undefined;
    if (!board) {
        phase1.push(`## ${c.id}`, '', '(no board was made for this passage)', '');
        phase2.push(`## ${c.id}`, '', '(no board was made for this passage)', '');
        continue;
    }

    const language = c.lang === 'vi' ? 'Vietnamese' : 'English';
    const slot = board.parts.find(part => part.id === board.slotPartId);
    const header = [
        `## ${c.id}: ${c.lesson} (${language}, ${/\[p\. /.test(c.passage) ? 'document pages' : 'video times'})`,
        '',
        `Kind of stuck: ${c.kind}`,
        c.confusion ? `The learner wrote: "${c.confusion}"` : 'The learner wrote nothing.',
        '',
        'Passage:',
        '```',
        c.passage,
        '```',
        '',
        `Board as the learner sees it (${board.shape === 'steps' ? 'steps' : 'map'}). Question: ${board.question}`,
        '',
        'Parts:',
        ...board.parts.map(part =>
            part.id === board.slotPartId ? `- [${part.id}] the empty box` : `- [${part.id}] ${part.title}${part.note ? ` — ${part.note}` : ''} (${place(part)})`
        ),
        '',
        'Links:',
        ...board.links.map(link => `- ${link.from} -> ${link.to}${link.label ? ` ("${link.label}")` : ''}`),
        '',
    ];
    const hidden = [
        'Hidden side (not shown to the learner before the box is filled):',
        `- Idea a right answer must contain: ${board.answerIdea.map((point, i) => `(${i + 1}) ${point}`).join(' ')}`,
        `- The box, once filled, shows: "${board.answerTitle}"`,
        `- It comes from lesson ${slot?.at}: "${slot?.quote}"`,
        '',
        'After the board:',
        `- Explain-back question: ${board.explain.question}`,
        `- Key points: ${board.explain.keyPoints.map((point, i) => `(${i + 1}) ${point}`).join(' ')}`,
        `- Model answer: ${board.explain.modelAnswer}`,
        `- Review card: front "${board.card.front}" / back "${board.card.back}"`,
        `- Flags: better=${board.better}, needsScreen=${board.needsScreen}`,
        '',
    ];

    // the answers: in a shuffled order, under letters that say nothing about what each was meant to be
    const checkRecord = load(checks, c.id) ?? record;
    const checked: Array<{ id: string; typed: string; verdict?: string; reply?: string; kind: string; previous?: string[] }> = checkRecord?.checks ?? [];
    const order = shuffled(checked, c.id);
    const shownAnswers = order.map((item, i) => {
        const shownId = `${c.id}-${LETTERS[i]}`;
        key[shownId] = { runId: item.id, kind: item.kind, verdict: item.verdict, tries: item.previous?.length ?? 0 };
        return { ...item, shownId };
    });

    phase1.push(...header, ...hidden);
    if (shownAnswers.length > 0) {
        phase1.push('Answers a learner typed into the empty box (label each right, partly or not_yet):', ...shownAnswers.map(item => `- ${item.shownId}: "${item.typed}"${earlier(item.previous)}`), '');
    }
    phase1.push('Your scores for this board:', '', '---', '');

    phase2.push(`## ${c.id}`, '', `Question on the board: ${board.question}`, `Idea a right answer must contain: ${board.answerIdea.join(' ')}`, '');
    for (const item of shownAnswers) {
        phase2.push(`- ${item.shownId}: the learner typed "${item.typed}"${earlier(item.previous)}. Tutor: verdict ${item.verdict ?? '(none)'}; reply (marks included): ${item.reply ?? '(no reply)'}`);
    }
    if (shownAnswers.length > 0) phase2.push('');
    // the question and the objection were asked in the run of the answer checks, which may be another folder than the boards
    const answer = checkRecord?.answer ?? record.answer;
    if (answer && !answer.error) {
        phase2.push(
            `- ${c.id}:answer: the learner asked, with the box empty: "${answer.question}". Tutor reply (marks included): ${answer.raw}`,
            `  (What the app told the tutor about the learner's marks on the board: ${JSON.stringify(answer.learnerFacts)})`,
            ''
        );
    }
    const objection = checkRecord?.objection ?? record.objection;
    if (objection?.result) {
        const o = objection.result;
        phase2.push(
            `- ${c.id}:objection: the learner wrote "${objection.objection}" (the box was ${objection.slotFilled ? 'filled, so the answer is on the board' : 'empty'}).`,
            `  Tutor's check: verdict ${o.verdict}; reply: ${o.reply}${o.quote ? ` Quote: "${o.quote}" at ${o.at}.` : ''}${o.correction ? ` Correction: ${o.correction}` : ''}`,
            '  (supported = the lesson backs the board, so the learner is wrong, or only partly right; too_simple = the board is right but leaves out something that matters, which the learner has right; wrong = the board says something the lesson contradicts.)',
            ''
        );
    }
    phase2.push('---', '');
}

writeFileSync(join(out, 'reader-phase1.md'), phase1.join('\n'));
writeFileSync(join(out, 'reader-phase2.md'), phase2.join('\n'));
writeFileSync(join(out, 'reader-key.json'), JSON.stringify(key, null, 2));
console.log(`Wrote packets for ${cases.length} passages and ${Object.keys(key).length} answers to ${out}`);
