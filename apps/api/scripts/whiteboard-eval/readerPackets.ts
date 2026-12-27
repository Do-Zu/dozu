/**
 * Writes what the readers of the step 1 retest get (see rubric.md), from the raw outputs of `run.ts`:
 *
 *   npx tsx --tsconfig scripts/whiteboard-eval/tsconfig.json scripts/whiteboard-eval/readerPackets.ts --out <run folder> --file <passages.json>
 *
 * - `reader-phase1.md`: each passage, the learner's line if there is one, and the board with the choices shuffled and
 *   nothing marked. The reader picks an answer before seeing anything else.
 * - `reader-phase2.md`: the right answers, the feedback, the empty box's quote, the explain-back, the review card and
 *   the tutor's replies.
 * - `reader-key.json`: which letter is the right one. Not given to the readers before phase 2.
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
    question: { text: string };
    objection?: { text: string; slotFilled: boolean };
}

function argument(name: string): string | undefined {
    const at = process.argv.indexOf(`--${name}`);
    return at === -1 ? undefined : process.argv[at + 1];
}

const out = resolve(argument('out') ?? '');
const file = argument('file');
if (!argument('out') || !file) throw new Error('Give --out <run folder> and --file <passages.json>.');
const cases = JSON.parse(readFileSync(resolve(file), 'utf8')) as Case[];

/** A small seeded shuffle, so the order of the choices is the same every time the packets are written. */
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

const LETTERS = 'ABCD';
const place = (part: WhiteboardBoard['parts'][number]) => (part.source === 'lesson' ? `lesson ${part.at}` : 'Added by AI');

const phase1: string[] = [
    '# Reader packet, phase 1: pick an answer for each board',
    '',
    'For each board, read the passage (the learner has it open beside the board). Then say which choice you pick, and how you chose it: by understanding the passage, or only from the wording, length, grammar, tone, or the board. Look at nothing else. Do not look for the answers.',
    '',
];
const phase2: string[] = [
    '# Reader packet, phase 2: the answers, the feedback and the replies',
    '',
    'Score every board with the seven items of rubric.md, and every reply with its three items. Use your phase 1 notes for item 5. For each explain-back check also say whether the outcome is fair for what the learner wrote (yes/no).',
    '',
];
const key: Record<string, { letters: string; right: string }> = {};

for (const c of cases) {
    let record: any;
    try {
        record = JSON.parse(readFileSync(join(out, 'cases', `${c.id}.json`), 'utf8'));
    } catch {
        phase1.push(`## ${c.id}`, '', '(no board was made for this passage)', '');
        phase2.push(`## ${c.id}`, '', '(no board was made for this passage)', '');
        continue;
    }
    const board = record.board?.shown as WhiteboardBoard | undefined;
    if (!board) {
        phase1.push(`## ${c.id}`, '', '(no board was made for this passage)', '');
        phase2.push(`## ${c.id}`, '', '(no board was made for this passage)', '');
        continue;
    }
    // The right choice goes to a letter that cycles with the passage number, so no letter is likelier than another; the wrong ones are shuffled.
    const rightChoice = board.choices.find(choice => choice.correct)!;
    const wrongChoices = shuffled(
        board.choices.filter(choice => !choice.correct),
        c.id
    );
    const order = [...wrongChoices];
    order.splice(cases.indexOf(c) % board.choices.length, 0, rightChoice);
    const right = LETTERS[order.findIndex(choice => choice.correct)];
    key[c.id] = { letters: order.map((_, i) => LETTERS[i]).join(''), right };

    const language = c.lang === 'vi' ? 'Vietnamese' : 'English';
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
    ];
    const shown = [
        `Board (${board.shape === 'steps' ? 'steps' : 'map'}). Question: ${board.question}`,
        '',
        'Parts:',
        ...board.parts.map(part =>
            part.id === board.slotPartId ? `- [${part.id}] the empty box` : `- [${part.id}] ${part.title}${part.note ? ` — ${part.note}` : ''} (${place(part)})`
        ),
        '',
        'Links:',
        ...board.links.map(link => `- ${link.from} -> ${link.to}${link.label ? ` ("${link.label}")` : ''}`),
        '',
        'Choices for the empty box:',
        ...order.map((choice, i) => `- ${LETTERS[i]}. ${choice.text}`),
        '',
    ];
    phase1.push(...header, ...shown, 'Your pick, and how you chose it:', '', '---', '');

    const slot = board.parts.find(part => part.id === board.slotPartId);
    const answer = record.answer;
    const objection = record.objection;
    phase2.push(
        ...header.slice(0, 1),
        '',
        ...shown.slice(0, shown.length - 1),
        `Right choice: ${right}. Feedback shown after a pick:`,
        ...order.map((choice, i) => `- ${LETTERS[i]}${choice.correct ? ' (right)' : ''}: ${choice.feedback}`),
        '',
        `The empty box, once filled, shows: "${board.answerTitle}". It comes from lesson ${slot?.at}: "${slot?.quote}"`,
        '',
        'After the board:',
        `- Explain-back question: ${board.explain.question}`,
        `- Key points: ${board.explain.keyPoints.map((point, i) => `(${i + 1}) ${point}`).join(' ')}`,
        `- Model answer: ${board.explain.modelAnswer}`,
        `- Review card: front "${board.card.front}" / back "${board.card.back}"`,
        `- Flags: better=${board.better}, needsScreen=${board.needsScreen}`,
        ''
    );
    if (answer && !answer.error) {
        phase2.push(
            `Tutor reply while the box is empty. The learner asked: "${answer.question}"`,
            `Reply as written (marks included): ${answer.raw}`,
            `(What the app told the tutor about the learner's marks on the board: ${JSON.stringify(answer.learnerFacts)})`,
            ''
        );
    }
    if (objection?.result) {
        const o = objection.result;
        phase2.push(
            `Objection. The learner wrote: "${objection.objection}" (the box was ${objection.slotFilled ? 'filled' : 'empty'}).`,
            `Tutor's check: verdict ${o.verdict}; reply: ${o.reply}${o.quote ? ` Quote: "${o.quote}" at ${o.at}.` : ''}${o.correction ? ` Correction: ${o.correction}` : ''}`,
            '(supported = the lesson backs the board, so the learner is wrong; too_simple = the board leaves out something that matters or the learner is right about something the lesson does not cover; wrong = the board says something the lesson contradicts.)',
            ''
        );
    }
    for (const kind of ['weak', 'good'] as const) {
        const check = record.explanations?.[kind];
        if (check?.result) {
            phase2.push(
                `Explain-back check (${kind} learner text). The learner wrote: "${check.learnerText}"`,
                `Tutor's check: outcome ${check.result.outcome}; key points ${check.result.points.map((p: { status: string }, i: number) => `(${i + 1}) ${p.status}`).join(' ')}; reply: ${check.result.reply}`,
                ''
            );
        }
    }
    phase2.push('---', '');
}

writeFileSync(join(out, 'reader-phase1.md'), phase1.join('\n'));
writeFileSync(join(out, 'reader-phase2.md'), phase2.join('\n'));
writeFileSync(join(out, 'reader-key.json'), JSON.stringify(key, null, 2));
console.log(`Wrote packets for ${Object.keys(key).length} boards to ${out}`);
