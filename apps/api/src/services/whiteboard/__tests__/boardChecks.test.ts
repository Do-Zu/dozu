/* eslint-disable no-undef */
import type { LessonUnit } from '@/services/chat/lessonSource';
import type { WhiteboardBoard } from '@/ai/schemas';
import {
    checkAnswerHidden,
    checkLanguage,
    checkLinks,
    checkQuote,
    checkShape,
    findQuote,
    normalizeForQuote,
    parsePlace,
    relabelUnmatched,
    verifyBoard,
    type BoardLanguage,
} from '../boardChecks';

const common = {
    shape: 'map' as const,
    explain: { question: '', keyPoints: [], modelAnswer: '' },
    card: { front: '', back: '' },
    better: 'board' as const,
    needsScreen: false,
};

interface Fixture {
    language: BoardLanguage;
    units: LessonUnit[];
    board: WhiteboardBoard;
    /** The text of the right choice, and a sentence that would give it away. */
    answer: string;
    giveaway: string;
    /** The place and exact words of the slot's evidence. */
    slotAt: string;
    /** Text in the other language, for the language check. */
    otherLanguageText: string;
}

const english: Fixture = {
    language: 'en',
    units: [
        { start: 744, text: 'The driver talks to the cluster manager and asks for resources.' },
        { start: 758, text: 'The cluster manager launches executors on the worker nodes.' },
        { start: 769, text: 'The driver turns your code into stages and splits those into tasks.' },
    ],
    board: {
        ...common,
        question: 'The Driver asks for resources. What does the Cluster Manager do next?',
        parts: [
            {
                id: 'driver',
                title: 'Driver',
                note: 'asks for resources',
                source: 'lesson',
                at: '12:24',
                quote: 'The driver talks to the cluster manager and asks for resources',
            },
            { id: 'slot', title: '?', note: '', source: 'lesson', at: '12:38', quote: 'launches executors on the worker nodes' },
            { id: 'exec', title: 'Executors', note: 'run the tasks', source: 'added', at: '', quote: '' },
        ],
        links: [
            { from: 'driver', to: 'slot', label: 'then it' },
            { from: 'slot', to: 'exec', label: 'so these run' },
        ],
        slotPartId: 'slot',
        choices: [
            { text: 'Launches Executors on the worker nodes', correct: true, feedback: 'Yes, it launches them.' },
            { text: 'Splits the code into tasks', correct: false, feedback: 'The Driver does that itself. What did it just ask for?' },
            { text: 'Sends tasks to the Executors', correct: false, feedback: 'Look at who holds your code.' },
        ],
        answerTitle: 'Launches Executors',
    },
    answer: 'Launches Executors on the worker nodes',
    giveaway: 'So the manager launches executors on the worker nodes',
    slotAt: '12:38',
    otherLanguageText: 'Quân Nam Hán bị nhử vào sâu trong sông rồi bị đánh khi nước triều rút',
};

const vietnamese: Fixture = {
    language: 'vi',
    units: [
        { start: 382, text: 'khi nước triều lên thì bãi cọc bị ngập hết không ai nhìn thấy' },
        { start: 391, text: 'lúc đấy ông cho thuyền nhẹ ra khiêu chiến rồi giả thua để nhử quân nam hán đuổi vào sâu trong sông' },
        { start: 404, text: 'đến khi nước triều rút thì quân ta mới quay lại đánh mạnh' },
    ],
    board: {
        ...common,
        question: 'Quân Nam Hán bị nhử vào sông khi nước triều lên. Ngô Quyền phản công vào lúc nào?',
        parts: [
            {
                id: 'stakes',
                title: 'Bãi cọc',
                note: 'nằm dưới nước, không ai nhìn thấy',
                source: 'lesson',
                at: '06:22',
                quote: 'khi nước triều lên thì bãi cọc bị ngập hết',
            },
            {
                id: 'lure',
                title: 'Thuyền nhẹ',
                note: 'giả thua để nhử địch vào sâu',
                source: 'lesson',
                at: '06:31',
                quote: 'giả thua để nhử quân nam hán đuổi vào sâu trong sông',
            },
            { id: 'slot', title: '?', note: '', source: 'lesson', at: '06:44', quote: 'đến khi nước triều rút thì quân ta mới quay lại đánh mạnh' },
            { id: 'ships', title: 'Thuyền Nam Hán', note: 'to và nặng', source: 'added', at: '', quote: '' },
        ],
        links: [
            { from: 'stakes', to: 'lure', label: 'giấu cọc' },
            { from: 'lure', to: 'slot', label: 'rồi' },
            { from: 'slot', to: 'ships', label: 'nên thuyền địch' },
        ],
        slotPartId: 'slot',
        choices: [
            { text: 'Khi nước triều rút', correct: true, feedback: 'Đúng, lúc đó cọc nhô lên.' },
            { text: 'Khi nước triều lên', correct: false, feedback: 'Lúc đó bãi cọc đang bị ngập nên chưa cản được thuyền địch.' },
            { text: 'Ngay khi thuyền địch vào sông', correct: false, feedback: 'Lúc đó địch chưa bị nhử vào sâu trong sông.' },
        ],
        answerTitle: 'Khi nước triều rút',
    },
    answer: 'Khi nước triều rút',
    giveaway: 'Ông đánh khi nước triều rút',
    slotAt: '06:44',
    otherLanguageText: 'The driver sends the tasks to the executors after the manager has launched them',
};

const clone = <T,>(value: T): T => structuredClone(value);

describe.each([
    ['English', english],
    ['Vietnamese', vietnamese],
])('board checks (%s)', (_name, fixture) => {
    const fresh = () => clone(fixture.board);
    const part = (board: WhiteboardBoard, id: string) => board.parts.find(p => p.id === id)!;

    it('lets a good board through every check', () => {
        const verdict = verifyBoard(fresh(), { units: fixture.units, language: fixture.language });

        expect(verdict.problems).toEqual([]);
        expect(verdict.board.parts.map(p => p.source)).toEqual(fresh().parts.map(p => p.source));
    });

    describe('1. the shape', () => {
        it('accepts 3 to 7 parts', () => {
            const board = fresh();
            while (board.parts.length < 7) board.parts.push({ id: `x${board.parts.length}`, title: 't', note: '', source: 'added', at: '', quote: '' });

            expect(checkShape(board)).toEqual([]);
            expect(checkShape({ ...board, parts: board.parts.slice(0, 2) })[0]).toMatch(/3 to 7 parts/);
            expect(checkShape({ ...board, parts: [...board.parts, { ...board.parts[0], id: 'eighth' }] })[0]).toMatch(/3 to 7 parts/);
        });

        it('wants unique part ids', () => {
            const board = fresh();
            board.parts[1].id = board.parts[0].id;

            expect(checkShape(board).join(' ')).toMatch(/same id/);
        });

        it('wants the empty box to be one of the parts', () => {
            expect(checkShape({ ...fresh(), slotPartId: 'nowhere' }).join(' ')).toMatch(/empty box/);
        });

        it('wants the empty box to have a link', () => {
            const board = fresh();
            board.links = board.links.filter(l => l.from !== board.slotPartId && l.to !== board.slotPartId);

            expect(checkShape(board).join(' ')).toMatch(/no link/);
        });

        it('accepts 3 or 4 choices', () => {
            const board = fresh();
            const extra = { text: 'Something else entirely', correct: false, feedback: 'No.' };

            expect(checkShape({ ...board, choices: [...board.choices, extra] })).toEqual([]);
            expect(checkShape({ ...board, choices: board.choices.slice(0, 2) })[0]).toMatch(/3 or 4 choices/);
            expect(checkShape({ ...board, choices: [...board.choices, extra, extra] })[0]).toMatch(/3 or 4 choices/);
        });

        it('wants exactly one right choice', () => {
            const board = fresh();
            const none = board.choices.map(c => ({ ...c, correct: false }));
            const two = board.choices.map((c, i) => ({ ...c, correct: i < 2 }));

            expect(checkShape({ ...board, choices: none }).join(' ')).toMatch(/exactly one right choice/);
            expect(checkShape({ ...board, choices: two }).join(' ')).toMatch(/exactly one right choice/);
        });
    });

    describe('2. the links', () => {
        it('accepts links between parts that exist', () => {
            expect(checkLinks(fresh())).toEqual([]);
        });

        it('names a link that starts or ends at a part that does not exist', () => {
            const board = fresh();
            board.links.push({ from: 'ghost', to: board.slotPartId, label: '' }, { from: board.slotPartId, to: 'phantom', label: '' });

            const problems = checkLinks(board);
            expect(problems).toHaveLength(2);
            expect(problems.join(' ')).toContain('ghost');
            expect(problems.join(' ')).toContain('phantom');
        });
    });

    describe('3. the answer stays hidden', () => {
        it('accepts a board that never says the answer', () => {
            expect(checkAnswerHidden(fresh())).toEqual([]);
        });

        it.each([
            ['the question', (b: WhiteboardBoard, g: string) => (b.question = `${b.question} ${g}`)],
            ['a part', (b: WhiteboardBoard, g: string) => (b.parts[0].note = g)],
            ['a link', (b: WhiteboardBoard, g: string) => (b.links[0].label = g)],
            ['the hint of a wrong choice', (b: WhiteboardBoard, g: string) => (b.choices[1].feedback = g)],
        ])('finds the answer in %s, whatever the case and punctuation', (_where, hide) => {
            const board = fresh();
            hide(board, fixture.giveaway.toUpperCase() + '!');

            expect(checkAnswerHidden(board).join(' ')).toMatch(/gives the answer away/);
        });

        it('finds the short title of the answer as well as the whole choice', () => {
            const board = fresh();
            board.links[0].label = `then ${fixture.board.answerTitle}`;

            expect(checkAnswerHidden(board)).not.toEqual([]);
        });

        it('does not count the empty box, the right choice or what comes after the answer', () => {
            const board = fresh();
            part(board, board.slotPartId).note = fixture.giveaway;
            board.choices[0].feedback = fixture.giveaway;
            board.explain.modelAnswer = fixture.giveaway;
            board.card.back = fixture.giveaway;

            expect(checkAnswerHidden(board)).toEqual([]);
        });

        it('does not find a short answer inside another word', () => {
            const board = fresh();
            board.choices[0].text = 'ten';
            board.answerTitle = 'ten';
            board.question = `${board.question} Listen to the lesson.`;

            expect(checkAnswerHidden(board)).toEqual([]);
        });
    });

    describe('4. the quote behind the answer', () => {
        it('finds the quote at the place given', () => {
            expect(checkQuote(fresh(), fixture.units)).toEqual([]);
        });

        it('ignores case, punctuation and spacing', () => {
            const board = fresh();
            const slot = part(board, board.slotPartId);
            slot.quote = `  “${slot.quote.toUpperCase().replace(/ /g, '  ')}”.  `;

            expect(checkQuote(board, fixture.units)).toEqual([]);
        });

        it('fails when the words are not in the lesson', () => {
            const board = fresh();
            part(board, board.slotPartId).quote = 'a sentence the teacher never said';

            expect(checkQuote(board, fixture.units).join(' ')).toMatch(/quote/);
        });

        it('fails when the words are in the lesson but not at the place given', () => {
            const board = fresh();
            part(board, board.slotPartId).at = fixture.language === 'en' ? '12:49' : '06:22';

            expect(checkQuote(board, fixture.units).join(' ')).toMatch(/not at/);
        });

        it('fails when the slot has no quote at all', () => {
            const board = fresh();
            const slot = part(board, board.slotPartId);
            slot.quote = '';
            slot.source = 'added';

            expect(checkQuote(board, fixture.units).join(' ')).toMatch(/quote/);
        });
    });

    describe('5. the language', () => {
        it('accepts a board in the language asked for', () => {
            expect(checkLanguage(fresh(), fixture.language)).toEqual([]);
        });

        it('refuses a board in the other language', () => {
            const wrong: BoardLanguage = fixture.language === 'en' ? 'vi' : 'en';

            expect(checkLanguage(fresh(), wrong).join(' ')).toMatch(/language/);
        });

        it('keeps technical terms and the lesson quotes out of the count', () => {
            const board = fresh();
            board.parts.forEach(p => (p.quote = fixture.otherLanguageText));

            expect(checkLanguage(board, fixture.language)).toEqual([]);
        });
    });

    describe('other parts whose quote is not found', () => {
        it('stay, but are labelled Added by AI', () => {
            const board = fresh();
            const other = part(board, board.parts.find(p => p.id !== board.slotPartId && p.source === 'lesson')!.id);
            other.quote = 'something the lesson does not say';

            const relabelled = relabelUnmatched(board, fixture.units);

            expect(relabelled.parts).toHaveLength(board.parts.length);
            expect(part(relabelled, other.id)).toMatchObject({ source: 'added', at: '', quote: '' });
            expect(part(relabelled, board.slotPartId).source).toBe('lesson');
            expect(other.source).toBe('lesson'); // the board it was given is not changed
        });

        it('include a lesson part without a quote', () => {
            const board = fresh();
            board.parts.find(p => p.id !== board.slotPartId && p.source === 'lesson')!.quote = '';

            expect(relabelUnmatched(board, fixture.units).parts.filter(p => p.source === 'added').length).toBeGreaterThan(
                board.parts.filter(p => p.source === 'added').length
            );
        });

        it('are counted by verifyBoard without failing the board', () => {
            const board = fresh();
            board.parts.find(p => p.id !== board.slotPartId && p.source === 'lesson')!.quote = 'not in the lesson';

            const verdict = verifyBoard(board, { units: fixture.units, language: fixture.language });

            expect(verdict.problems).toEqual([]);
            expect(verdict.quotes.relabelled).toBe(1);
        });
    });

    it('reports every failed check together, so one repair can fix them all', () => {
        const board = fresh();
        board.parts = board.parts.slice(0, 2);
        board.links.push({ from: 'ghost', to: board.slotPartId, label: '' });

        expect(verifyBoard(board, { units: fixture.units, language: fixture.language }).problems.length).toBeGreaterThanOrEqual(2);
    });
});

describe('finding a quote in the lesson', () => {
    const units: LessonUnit[] = [
        { start: 744, text: 'The driver talks to the cluster manager' },
        { start: 758, text: 'and asks for resources.' },
        { start: 800, text: 'Something else.' },
        { page: 4, text: 'Insulin lowers blood glucose.' },
        { page: 4, text: 'Glucagon raises it again.' },
    ];

    it('finds a quote that runs over the end of one caption line', () => {
        expect(findQuote('cluster manager and asks', '12:24', units)).toBe('at');
    });

    it('does not let spacing, case, punctuation or a missing space break a match', () => {
        expect(findQuote('THE-DRIVER, talks to the clustermanager', '12:24', units)).toBe('at');
    });

    it('keeps accents, because only case, punctuation and spacing are ignored', () => {
        const vi: LessonUnit[] = [{ start: 382, text: 'khi nước triều lên' }];

        expect(findQuote('Khi nước TRIỀU lên.', '06:22', vi)).toBe('at');
        expect(findQuote('khi nuoc trieu len', '06:22', vi)).toBe('none');
    });

    it('says when the words are in the lesson but somewhere else', () => {
        expect(findQuote('Something else', '12:24', units)).toBe('elsewhere');
    });

    it('says none when the words are nowhere in the lesson', () => {
        expect(findQuote('the executor crashed', '12:24', units)).toBe('none');
    });

    it('reads a PDF page whatever way it is written, over all the chunks of the page', () => {
        for (const at of ['p. 4', 'p.4', 'page 4', 'trang 4', '4']) {
            expect(findQuote('lowers blood glucose glucagon raises', at, units)).toBe('at');
        }
        expect(findQuote('insulin lowers', 'p. 5', units)).toBe('elsewhere');
    });

    it('never matches an empty quote', () => {
        expect(findQuote('  ...  ', '12:24', units)).toBe('none');
    });
});

describe('places', () => {
    it('reads a time, with hours, or a page', () => {
        expect(parsePlace('12:24')).toEqual({ seconds: 744 });
        expect(parsePlace('1:02:03')).toEqual({ seconds: 3723 });
        expect(parsePlace('[03:28]')).toEqual({ seconds: 208 });
        expect(parsePlace('p. 12')).toEqual({ page: 12 });
        expect(parsePlace('trang 3')).toEqual({ page: 3 });
        expect(parsePlace('')).toBeNull();
        expect(parsePlace('around noon')).toBeNull();
    });

    it('normalises text the same way for both sides of a match', () => {
        expect(normalizeForQuote('  Hello, World! ')).toBe(normalizeForQuote('hello world'));
    });
});
