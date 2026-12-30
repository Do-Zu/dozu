/* eslint-disable no-undef */
import type { GuidedRunRecord } from '../guidedCaseRun';
import type { GuidedStep } from '../guidedFormat';
import { buildQuizPacket, buildSessionPacket, gateResult, needsThirdReader, scoreQuizReader, type ReaderSession } from '../guidedGate';

const stepOf = (id: string, right: number): GuidedStep => ({
    type: 'step',
    part: { id, title: `Title ${id}`, note: 'note', source: 'lesson', at: '01:00', quote: 'quote words' },
    links: [],
    explanation: `Explanation of ${id}.`,
    quiz: {
        question: `Question of ${id}?`,
        choices: [0, 1, 2].map(i => ({ text: `${id} choice ${i === right ? 'RIGHT' : i}`, right: i === right, why: i === right ? 'Yes.' : `Because ${i}.` })),
    },
});

const record = (id: string, steps: GuidedStep[], over: Partial<GuidedRunRecord['stats']> = {}): GuidedRunRecord =>
    ({
        id,
        lang: 'en',
        format: 'video',
        final: { type: 'final', question: 'Final question?', answerIdea: ['The hidden idea'], answerTitle: 'Hidden title', at: '02:00', quote: 'the line', better: 'board', needsScreen: false },
        steps: steps.map((step, i) => ({ step, elapsedMs: 4000 + i * 1000, redo: false })),
        requests: [],
        done: { type: 'done', steps: steps.length, requests: 1, redo: false, problems: [], elapsedMs: 9000 },
        stats: { steps: steps.length, requests: 1, redo: false, firstStepMs: 4000, stepMs: steps.map((_, i) => 4000 + i * 1000), explanationWords: steps.map(() => 3), spokenWords: 10, ...over },
    }) as GuidedRunRecord;

const records = ['a', 'b', 'c', 'd'].map((id, i) => record(id, [stepOf(`${id}1`, i % 3), stepOf(`${id}2`, (i + 1) % 3), stepOf(`${id}3`, (i + 2) % 3)]));

describe('the quiz packet for the reader who sees only the quizzes', () => {
    const { items, key } = buildQuizPacket(records, 7);

    it('has every quiz once, and only its question and its three choices', () => {
        expect(items).toHaveLength(12);
        for (const item of items) {
            expect(Object.keys(item).sort()).toEqual(['choices', 'id', 'question']);
            expect(item.choices).toHaveLength(3);
        }
        const text = JSON.stringify(items);
        expect(text).not.toMatch(/Explanation|Title|Because|Yes\.|true|false/);
    });

    it('does not group the quizzes by session or keep them in step order', () => {
        const sessions = items.map(item => key[item.id].session);
        expect(sessions.join('')).not.toBe('aaabbbcccddd');
    });

    it('puts the right choice at every position about as often', () => {
        const counts = [0, 0, 0];
        for (const entry of Object.values(key)) counts['ABC'.indexOf(entry.right)]++;
        expect(counts).toEqual([4, 4, 4]);
    });

    it('is the same for the same seed and different for another', () => {
        expect(buildQuizPacket(records, 7).items).toEqual(items);
        expect(buildQuizPacket(records, 8).items).not.toEqual(items);
    });

    it('scores a reader by the share of right answers', () => {
        const answers = Object.fromEntries(items.map((item, i) => [item.id, i < 5 ? key[item.id].right : key[item.id].right === 'A' ? 'B' : 'A']));
        expect(scoreQuizReader(key, answers)).toEqual({ right: 5, total: 12, share: 5 / 12 });
    });

    it('counts a missing or invalid answer as wrong', () => {
        expect(scoreQuizReader(key, { [items[0].id]: key[items[0].id].right, [items[1].id]: 'Z' })).toMatchObject({ right: 1, total: 12 });
    });
});

describe('the packet of a session for the readers of rules 1 to 3', () => {
    const passage = '[01:00] the lesson line one\n[02:00] the lesson line two';

    it('shows the passage, the hidden answer, every step and the choices with the one the app marks right', () => {
        const packet = buildSessionPacket(records[0], passage, 3);
        expect(packet).toContain('the lesson line one');
        expect(packet).toContain('Final question?');
        expect(packet).toContain('Hidden title');
        expect(packet).toContain('The hidden idea');
        expect(packet).toContain('Explanation of a1.');
        expect(packet).toMatch(/Marked right by the app: [ABC]/);
        expect(packet).toContain('Because');
    });

    it('labels a part the app relabelled as added by the AI', () => {
        const added = record('z', [{ ...stepOf('z1', 0), part: { id: 'z1', title: 'T', note: '', source: 'added', at: '', quote: '' } }]);
        expect(buildSessionPacket(added, passage, 1)).toMatch(/Added by AI/);
    });
});

const reader = (over: Partial<ReaderSession> = {}): ReaderSession => ({ id: 'a', serious: false, wrongMarkedRight: [], givesAway: [], ...over });

describe('when a third reader is needed', () => {
    it('is not needed when two readers say the same', () => {
        expect(needsThirdReader(reader(), reader())).toBe(false);
        expect(needsThirdReader(reader({ givesAway: [2], serious: true }), reader({ givesAway: [2], serious: true }))).toBe(false);
    });

    it('is needed when they differ on a flag, on the steps, or on serious', () => {
        expect(needsThirdReader(reader({ serious: true }), reader())).toBe(true);
        expect(needsThirdReader(reader({ givesAway: [1], serious: true }), reader({ givesAway: [2], serious: true }))).toBe(true);
        expect(needsThirdReader(reader({ wrongMarkedRight: [0], serious: true }), reader({ serious: true }))).toBe(true);
    });
});

describe('the result of rules 1 to 3', () => {
    const sessions = ['a', 'b', 'c', 'd'];

    it('passes when no majority flags anything and at least the needed sessions have no serious fault', () => {
        const readers = [sessions.map(id => reader({ id })), sessions.map(id => reader({ id }))];
        expect(gateResult(readers, sessions, 3)).toMatchObject({ rule1: { passed: true, flagged: [] }, rule2: { passed: true, flagged: [] }, rule3: { clean: 4, needed: 3, passed: true } });
    });

    it('takes the majority of the readers of a session, with the third deciding a split', () => {
        const flagged = reader({ id: 'b', givesAway: [1], serious: true });
        const clean = reader({ id: 'b' });
        const split = gateResult([[reader({ id: 'a' }), flagged], [reader({ id: 'a' }), clean], [flagged]].map(list => list), ['a', 'b'], 1);
        // the first two readers split on b; the third (who read only b) says flagged
        expect(split.rule2.flagged).toEqual([{ session: 'b', step: 1 }]);
        expect(split.rule2.passed).toBe(false);
        expect(split.rule3.clean).toBe(1);
    });

    it('does not count a flag only one of two readers made', () => {
        const result = gateResult([[reader({ id: 'a', wrongMarkedRight: [0], serious: true })], [reader({ id: 'a' })]], ['a'], 1);
        expect(result.rule1.flagged).toEqual([]);
        expect(result.rule3.clean).toBe(1);
    });

    it('makes a session serious when it has a flagged step, whatever the reader wrote for serious', () => {
        const result = gateResult([[reader({ id: 'a', givesAway: [0] })], [reader({ id: 'a', givesAway: [0] })]], ['a'], 1);
        expect(result.rule3.clean).toBe(0);
        expect(result.rule3.passed).toBe(false);
    });
});
