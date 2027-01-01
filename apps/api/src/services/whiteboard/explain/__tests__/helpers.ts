import type { LessonUnit } from '@/services/chat/lessonSource';
import type { ExplainCheckContext } from '../checks';
import type { ExplainPlan } from '../format';
import type { ExplainStreamer } from '../session';

/**
 * What the tests of the explaining writer share: a small made-up lesson in two languages, canned replies in the format the
 * model writes (the text is generic sentences that pass the checks; it says nothing about how well a real AI explains),
 * and a streamer that gives a fixed text.
 */

/** The lesson lines of a passage as the prompts show them, read back into lesson units. */
export function unitsFromExcerpts(excerpts: string): LessonUnit[] {
    return excerpts.split('\n').flatMap((line): LessonUnit[] => {
        const pdf = /^\[p\.\s*(\d+)\]\s*(.*)$/.exec(line);
        if (pdf) return [{ page: Number(pdf[1]), text: pdf[2] }];
        const video = /^\[(?:(\d+):)?(\d+):(\d{2})\]\s*(.*)$/.exec(line);
        return video ? [{ start: Number(video[1] ?? 0) * 3600 + Number(video[2]) * 60 + Number(video[3]), text: video[4] }] : [];
    });
}

export const PASSAGE_EN = [
    '[01:05] a tank holds water and a pipe leads from the tank to a tap',
    '[01:20] when you open the tap the water runs down the pipe because the tank is higher than the tap',
    '[01:38] if the tank is lower than the tap the water cannot run out by itself',
].join('\n');

export const PASSAGE_VI = [
    '[01:05] một cái bể chứa nước và có một ống dẫn từ bể đến vòi',
    '[01:20] khi mở vòi nước chảy xuống theo ống vì bể nằm cao hơn vòi',
    '[01:38] nếu bể thấp hơn vòi thì nước không tự chảy ra được',
].join('\n');

export interface Lesson {
    lang: 'en' | 'vi';
    format: 'video' | 'pdf';
    kind: string;
    lesson: string;
    passage: string;
    confusion?: string;
}

export const caseEn = (extra: Partial<Lesson> = {}): Lesson => ({
    lang: 'en',
    format: 'video',
    kind: 'Why it works',
    lesson: 'Why water runs from a tank',
    passage: PASSAGE_EN,
    confusion: 'I do not see why the height matters.',
    ...extra,
});

export const caseVi = (extra: Partial<Lesson> = {}): Lesson => caseEn({ lang: 'vi', lesson: 'Vì sao nước chảy từ bể', passage: PASSAGE_VI, ...extra });

/** A plan with the names of its steps and everything else filled in, for the tests. */
export const planOf = (names: string[], extra: Partial<ExplainPlan> = {}): ExplainPlan => ({
    type: 'plan',
    title: 'The plan',
    better: 'board',
    steps: names.map(name => ({ name, board: 'things placed and joined' })),
    reason: { say: 'The reason.', step: 1 },
    introduce: [],
    ending: { case: 'A new case.', differs: 'No step tells it.' },
    pictures: [],
    ...extra,
});

export const contextEn = (): ExplainCheckContext => ({ units: unitsFromExcerpts(PASSAGE_EN), language: 'en' });
export const contextVi = (): ExplainCheckContext => ({ units: unitsFromExcerpts(PASSAGE_VI), language: 'vi' });

/** A streamer that gives the texts of the requests in turn, in chunks of `size` characters. */
export function scripted(texts: string[], size = 17): ExplainStreamer & { calls: Array<{ prompt: string; system: string; note: string }> } {
    const calls: Array<{ prompt: string; system: string; note: string }> = [];
    const streamer: ExplainStreamer = (prompt, options) => {
        calls.push({ prompt, system: options.system, note: options.note });
        const text = texts[calls.length - 1] ?? '';
        return (async function* () {
            for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
        })();
    };
    return Object.assign(streamer, { calls });
}

const TEXT = {
    en: {
        title: 'The two ideas',
        names: ['The first idea', 'How they work together', 'Seeing it in a real case'],
        boards: ['two boxes joined by an arrow', 'a signal travelling along the arrow', 'one box kept, one dropped, and a real picture'],
        reason: 'The first idea leads to the second.',
        introduce: { word: 'first idea', is: 'the idea the lesson starts from' },
        ending: { case: 'The second idea is missing.', differs: 'no step takes the second idea away' },
        picture: 'a real example',
        say: [
            ['First we meet the first idea of the lesson.', 'Next to it stands the second idea.', 'The first idea leads to the second one.'],
            ['The lesson gives three small words to remember.', 'The middle word is the one that matters here.', 'Now the first idea sends its signal to the second.', 'Then we look through both until the second fits.'],
            ['Only the first idea stays, and the second goes.', 'Side by side, they differ in what they do.', 'A real example of the first idea helps to see it.'],
        ],
        question: 'What would change if the second idea were missing, and why?',
        answer: 'The first idea would no longer lead anywhere, because the lesson says it leads to the second.',
        pick: 'The title and description show the thing the sentence needs.',
        turn: 'Only a different thing is shown.',
    },
    vi: {
        title: 'Hai ý của bài',
        names: ['Ý đầu tiên', 'Hai ý làm việc cùng nhau', 'Xem một trường hợp thật'],
        boards: ['hai ô nối bằng một mũi tên', 'một tín hiệu đi dọc mũi tên', 'một ô được giữ, một ô bị bỏ, và một ảnh thật'],
        reason: 'Ý thứ nhất dẫn đến ý thứ hai.',
        introduce: { word: 'ý đầu tiên', is: 'ý mà bài học bắt đầu từ đó' },
        ending: { case: 'Thiếu ý thứ hai.', differs: 'không bước nào bỏ ý thứ hai đi' },
        picture: 'một ví dụ thật',
        say: [
            ['Trước hết, ta gặp ý đầu tiên của bài học.', 'Bên cạnh nó là ý thứ hai.', 'Ý thứ nhất dẫn đến ý thứ hai.'],
            ['Bài học cho ba chữ nhỏ để nhớ.', 'Chữ ở giữa là chữ quan trọng ở đây.', 'Bây giờ ý thứ nhất gửi tín hiệu sang ý thứ hai.', 'Rồi ta nhìn qua cả hai cho đến khi ý thứ hai phù hợp.'],
            ['Chỉ ý thứ nhất ở lại, còn ý thứ hai thì bỏ đi.', 'Đặt cạnh nhau, chúng khác nhau ở việc chúng làm.', 'Một ví dụ thật về ý thứ nhất giúp ta nhìn rõ hơn.'],
        ],
        question: 'Điều gì sẽ thay đổi nếu thiếu ý thứ hai, và vì sao?',
        answer: 'Ý thứ nhất sẽ không còn dẫn đến đâu cả, vì bài học nói nó dẫn đến ý thứ hai.',
        pick: 'Tên và phần mô tả cho thấy đúng thứ mà câu cần.',
        turn: 'Chỉ có một thứ khác được cho thấy.',
    },
} as const;

/** The label and the first words of a lesson line, from a passage. */
function lines(passage: string): Array<{ at: string; quote: string }> {
    const out = passage.split('\n').flatMap(line => {
        const match = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
        return match ? [{ at: match[1], quote: match[2].split(/\s+/).slice(0, 8).join(' ') }] : [];
    });
    return out.length > 0 ? out : [{ at: '0:00', quote: '' }];
}

const json = (value: unknown) => JSON.stringify(value);

interface Reply {
    /** Write the plan first. */
    plan: boolean;
    /** The step to start from (0-based). */
    from: number;
    /** Make step 2 use a thing that is not on the board. */
    breakStep2: boolean;
}

/** The canned reply: one object per line. */
export function fakeReply(lesson: Lesson, options: Reply): string {
    const t = TEXT[lesson.lang];
    const place = lines(lesson.passage);
    const at = (i: number) => place[Math.min(i, place.length - 1)];
    const lessonSentence = (say: string, i: number, move: unknown) => ({ say, source: 'lesson', at: at(i).at, quote: at(i).quote, move });
    const addedSentence = (say: string, move: unknown) => ({ say, source: 'added', at: '', quote: '', move });
    const request = { words: ['example', 'photograph'], shows: lesson.lang === 'vi' ? 'một ví dụ thật' : 'a real example', kind: 'photo' };
    const arrow = lesson.lang === 'vi' ? 'Ý một dẫn đến ý hai' : 'The first idea leads to the second';

    const steps = [
        {
            type: 'step',
            name: t.names[0],
            sentences: [
                lessonSentence(t.say[0][0], 0, { type: 'place', id: 'a1', shape: 'circle', icon: '', name: lesson.lang === 'vi' ? 'Ý một' : 'First idea' }),
                addedSentence(t.say[0][1], { type: 'place', id: 'a2', shape: 'box', icon: '', name: lesson.lang === 'vi' ? 'Ý hai' : 'Second idea' }),
                addedSentence(t.say[0][2], { type: 'connect', from: 'a1', to: 'a2', label: lesson.lang === 'vi' ? 'dẫn đến' : 'leads to', reads: arrow }),
            ],
        },
        {
            type: 'step',
            name: t.names[1],
            sentences: [
                lessonSentence(t.say[1][0], 1, { type: 'write', id: 'w1', text: 'one two three', as: 'words' }),
                addedSentence(t.say[1][1], { type: 'mark', id: options.breakStep2 ? 'zz' : 'w1', words: 'two' }),
                addedSentence(t.say[1][2], { type: 'send', from: 'a1', to: 'a2', what: lesson.lang === 'vi' ? 'một tín hiệu' : 'a signal' }),
                addedSentence(t.say[1][3], { type: 'search', through: ['a1', 'a2'], found: 'a2' }),
            ],
        },
        {
            type: 'step',
            name: t.names[2],
            sentences: [
                lessonSentence(t.say[2][0], 2, { type: 'keep', stay: ['a1'], go: ['a2'] }),
                addedSentence(t.say[2][1], { type: 'compare', a: 'a1', b: 'a2', on: lesson.lang === 'vi' ? 'việc chúng làm' : 'what they do', aShows: 'x', bShows: 'y' }),
                addedSentence(t.say[2][2], { type: 'picture', of: 'a1', ...request }),
            ],
        },
    ];

    const out: unknown[] = [];
    if (options.plan) {
        out.push({
            type: 'plan',
            title: t.title,
            better: 'board',
            steps: t.names.map((name, i) => ({ name, board: t.boards[i] })),
            reason: { say: t.reason, step: 1 },
            introduce: [{ ...t.introduce, step: 1 }],
            ending: t.ending,
            pictures: [{ of: t.picture, step: 3 }],
        });
    }
    out.push(...steps.slice(options.from));
    out.push({ type: 'final', question: t.question, answer: t.answer, at: at(1).at, quote: at(1).quote });
    out.push({ type: 'end' });
    return out.map(json).join('\n') + '\n';
}

