import fluImage from './flu.jpg';
import tcellImage from './tcell.jpg';
import type { StepQuestion } from '../questions';
import type { LessonLine, Move, PictureImage, Sentence, Session } from '../types';

/**
 * The one fixed sample of the player: the approved immune-memory session of the design canvas, in English and
 * Vietnamese, with the same words. 4 steps, 14 sentences, and all nine moves. Nothing here comes from the AI or the
 * server. The two pictures are public domain (see `PICTURES` for makers); they are shrunk copies kept beside this file.
 */

type Lang = 'en' | 'vi';
type Module = string | { src: string };
const url = (m: Module): string => (typeof m === 'string' ? m : m.src);

const PICTURES: Record<'flu' | 'tcell', Record<Lang, Omit<PictureImage, 'src'>> & { src: Module }> = {
    flu: {
        src: fluImage,
        en: { alt: 'Flu viruses under an electron microscope: round, with a fuzzy outer coat', note: 'The outer coat is what your body learns to spot.', maker: 'Dr. F. A. Murphy, CDC', licence: 'public-domain' },
        vi: { alt: 'Vi-rút cúm dưới kính hiển vi điện tử: tròn, có lớp vỏ xù bên ngoài', note: 'Lớp vỏ ngoài là thứ cơ thể học cách nhận ra.', maker: 'Dr. F. A. Murphy, CDC', licence: 'public-domain' },
    },
    tcell: {
        src: tcellImage,
        en: { alt: 'A T cell under an electron microscope, colored blue', note: 'Seen through an electron microscope, with color added.', maker: 'NIAID/NIH', licence: 'public-domain' },
        vi: { alt: 'Tế bào T dưới kính hiển vi điện tử, tô màu xanh', note: 'Nhìn qua kính hiển vi điện tử, đã thêm màu.', maker: 'NIAID/NIH', licence: 'public-domain' },
    },
};

const image = (which: 'flu' | 'tcell', lang: Lang): PictureImage => ({ src: url(PICTURES[which].src), ...PICTURES[which][lang] });

interface Words {
    title: string;
    steps: string[];
    vaccine: string;
    system: string;
    shape: string;
    flu: string;
    defenders: string[];
    found: string;
    slow: string;
    tcell: string;
    copies: string;
    memory: string;
    virus: string;
    same: string;
    noSearch: string;
    atOnce: string;
    first: string;
    second: string;
    point: string;
    firstShows: string;
    secondShows: string;
    result: string;
    say: string[];
}

const EN: Words = {
    title: 'Immune memory',
    steps: ['First meeting', 'What stays behind', 'Second meeting', 'Side by side'],
    vaccine: 'Vaccine',
    system: 'Your immune system',
    shape: 'Only its shape',
    flu: 'A real flu virus',
    defenders: ['Square', 'Round', 'Diamond', 'Cross', 'Triangle', 'Hexagon'],
    found: 'Triangle',
    slow: 'First response: slow',
    tcell: 'A real defender: a T cell',
    copies: 'Many copies',
    memory: 'Memory cells',
    virus: 'The real virus',
    same: 'Same shape',
    noSearch: 'Almost no search',
    atOnce: 'Responds at once',
    first: 'First response',
    second: 'Second response',
    point: 'Time until the body responds',
    firstShows: 'Search, then copy, then act',
    secondShows: 'Starts from memory',
    result: 'Second response: almost no wait',
    say: [
        'A vaccine shows your body what the virus looks like.',
        'Nothing in there has met this shape before.',
        'So your body has to search for a defender that fits.',
        'That search is why the first response is slow.',
        'The defender that fits makes many copies of itself.',
        'Once the threat is gone, most of them disappear.',
        'A few stay behind and remember the shape.',
        'Later, the real virus arrives with the same shape.',
        'This time your body barely has to search.',
        'The memory cells know it and respond at once.',
        'Now put the two responses side by side.',
        'The first one had to search, then copy, then act.',
        'The second one starts from memory.',
        'So the second response starts almost at once.',
    ],
};

const VI: Words = {
    title: 'Trí nhớ miễn dịch',
    steps: ['Lần gặp đầu', 'Điều còn lại', 'Lần gặp thứ hai', 'So sánh'],
    vaccine: 'Vắc-xin',
    system: 'Hệ miễn dịch của bạn',
    shape: 'Chỉ có hình dạng',
    flu: 'Một con vi-rút cúm thật',
    defenders: ['Vuông', 'Tròn', 'Thoi', 'Chữ thập', 'Tam giác', 'Lục giác'],
    found: 'Tam giác',
    slow: 'Phản ứng đầu: chậm',
    tcell: 'Tế bào phòng vệ thật: tế bào T',
    copies: 'Nhiều bản sao',
    memory: 'Tế bào nhớ',
    virus: 'Vi-rút thật',
    same: 'Cùng hình dạng',
    noSearch: 'Gần như không phải tìm',
    atOnce: 'Phản ứng ngay',
    first: 'Phản ứng lần đầu',
    second: 'Phản ứng lần hai',
    point: 'Thời gian đến khi cơ thể phản ứng',
    firstShows: 'Tìm, nhân lên rồi hành động',
    secondShows: 'Bắt đầu từ trí nhớ',
    result: 'Phản ứng lần hai: gần như không phải chờ',
    say: [
        'Vắc-xin cho cơ thể bạn thấy con vi-rút trông như thế nào.',
        'Chưa có gì bên trong từng gặp hình dạng này.',
        'Vì vậy cơ thể phải tìm một tế bào phòng vệ khớp với nó.',
        'Việc tìm kiếm đó khiến phản ứng đầu tiên chậm.',
        'Tế bào khớp tự nhân lên thành nhiều bản sao.',
        'Khi mối đe dọa qua đi, phần lớn chúng biến mất.',
        'Một ít ở lại và ghi nhớ hình dạng đó.',
        'Về sau, vi-rút thật đến với đúng hình dạng ấy.',
        'Lần này cơ thể gần như không phải tìm nữa.',
        'Các tế bào nhớ nhận ra nó và phản ứng ngay.',
        'Bây giờ hãy đặt hai phản ứng cạnh nhau.',
        'Lần đầu phải tìm, nhân lên rồi mới hành động.',
        'Lần thứ hai bắt đầu ngay từ trí nhớ.',
        'Nên phản ứng thứ hai bắt đầu gần như ngay lập tức.',
    ],
};

/** Where the lesson says each sentence: the times of the canvas ('' for what the AI adds). */
const AT = ['04:12', '04:58', '', '04:58', '', '', '05:31', '06:05', '', '06:05', '', '', '', '06:05'];

const movesOf = (w: Words, lang: Lang): Move[][] => [
    [
        { type: 'picture', of: w.flu, words: ['flu virus', 'electron microscope'], shows: 'a flu virus with its outer coat', kind: 'photo', image: image('flu', lang) },
        { type: 'place', id: 'vaccine', shape: 'icon', icon: 'syringe', name: w.vaccine },
        { type: 'place', id: 'system', shape: 'box', name: w.system },
        { type: 'send', from: 'vaccine', to: 'system', what: w.shape },
    ],
    [],
    [{ type: 'search', through: w.defenders, found: w.found, inside: 'system' }],
    [{ type: 'write', id: 'slow', text: w.slow, as: 'words' }],
    [
        { type: 'picture', of: w.tcell, words: ['t cell', 'electron microscope'], shows: 'a T cell, a defender of the immune system', kind: 'photo', image: image('tcell', lang) },
        { type: 'place', id: 'copies', shape: 'cloud', name: w.copies },
        { type: 'send', from: w.tcell, to: 'copies', what: w.copies },
    ],
    [{ type: 'keep', stay: [], go: ['copies'] }],
    [
        { type: 'place', id: 'memory', shape: 'icon', icon: 'brain', name: w.memory },
        { type: 'connect', from: 'copies', to: 'memory', label: '', reads: 'a few of the copies stay behind as memory cells' },
        { type: 'keep', stay: ['memory'], go: [] },
    ],
    [
        { type: 'place', id: 'virus', shape: 'icon', icon: 'bug', name: w.virus },
        { type: 'send', from: 'virus', to: 'system', what: w.same },
    ],
    [{ type: 'connect', from: 'virus', to: 'memory', label: w.noSearch, reads: 'the real virus meets the memory cells with almost no search' }],
    [{ type: 'send', from: 'memory', to: 'virus', what: w.atOnce }],
    [{ type: 'compare', a: w.first, b: w.second, on: w.point, aShows: w.firstShows, bShows: w.secondShows }],
    [{ type: 'mark', id: w.first, words: w.firstShows }],
    [{ type: 'mark', id: w.second, words: w.secondShows }],
    [{ type: 'write', id: 'result', text: w.result, as: 'words' }],
];

/** The sentences of each step: 4, 3, 3, 4. */
const STEP_SIZES = [4, 3, 3, 4];

const build = (w: Words, lang: Lang): Session => {
    const moves = movesOf(w, lang);
    let g = 0;
    return {
        title: w.title,
        steps: STEP_SIZES.map((size, s) => ({
            name: w.steps[s],
            sentences: Array.from({ length: size }, (): Sentence => {
                const sentence: Sentence = { say: w.say[g], source: AT[g] ? 'lesson' : 'added', at: AT[g], moves: moves[g] };
                g += 1;
                return sentence;
            }),
        })),
    };
};

/**
 * The question that closes a step, written by hand for the sample (the page has no AI): for steps 2, 3 and 4, and none for step
 * 1, which ends as it always did. They follow the rules of docs/whiteboard-step-questions.md: a new case, answered by naming one
 * part of the board, a reason, and the sentence that helps (step and number, from 1).
 */
const QUESTIONS: Record<Lang, Array<StepQuestion | undefined>> = {
    en: [
        undefined,
        {
            ask: 'A year later the same flu shot comes again, with the same shape. Which part of the board answers it first?',
            answer: 'memory',
            why: 'The cells that stayed behind remember the shape, so they are the ones that answer it.',
            help: { step: 2, sentence: 3 },
        },
        {
            ask: 'Now a virus comes with a shape nobody has met. Which part of the board says how its first response will go?',
            answer: 'slow',
            why: 'Nothing remembers a new shape, so the body has to search again, and that makes the first response slow.',
            help: { step: 1, sentence: 3 },
        },
        {
            ask: 'A third time, the same virus comes back. Which part of the board says how long the body waits?',
            answer: 'result',
            why: 'The memory cells are still there, so the body starts from them and hardly waits at all.',
            help: { step: 3, sentence: 2 },
        },
    ],
    vi: [
        undefined,
        {
            ask: 'Một năm sau, mũi tiêm cúm đó lại đến với đúng hình dạng cũ. Phần nào trên bảng sẽ trả lời nó trước?',
            answer: 'memory',
            why: 'Những tế bào ở lại đã ghi nhớ hình dạng đó, nên chính chúng trả lời nó.',
            help: { step: 2, sentence: 3 },
        },
        {
            ask: 'Giờ có một vi-rút mang hình dạng chưa ai từng gặp. Phần nào trên bảng nói phản ứng đầu của nó sẽ thế nào?',
            answer: 'slow',
            why: 'Chưa có gì nhớ hình dạng mới, nên cơ thể lại phải tìm, và điều đó làm phản ứng đầu chậm.',
            help: { step: 1, sentence: 3 },
        },
        {
            ask: 'Lần thứ ba, chính vi-rút ấy quay lại. Phần nào trên bảng nói cơ thể phải chờ bao lâu?',
            answer: 'result',
            why: 'Tế bào nhớ vẫn còn đó, nên cơ thể bắt đầu từ chúng và hầu như không phải chờ.',
            help: { step: 3, sentence: 2 },
        },
    ],
};

export interface Sample {
    lang: Lang;
    session: Session;
    /** The question that closes each step (from 0), where there is one. */
    questions: Array<StepQuestion | undefined>;
    lesson: { name: string; passage: string; question: string; lines: LessonLine[] };
}

const LESSON: Record<Lang, Sample['lesson']> = {
    en: {
        name: 'Immune memory',
        passage: '04:12 to 06:05',
        question: 'Why does the body react faster the second time?',
        lines: [
            { at: '03:40', text: 'A vaccine does not contain a working virus.' },
            { at: '04:12', text: 'It only shows your immune system what the virus looks like.' },
            { at: '04:58', text: 'The first response is slow, because nothing has seen this shape before.' },
            { at: '05:31', text: 'Afterwards some cells stay behind and remember it.' },
            { at: '06:05', text: 'So the next time, the response starts almost at once.' },
            { at: '06:30', text: 'That is also why a booster works.' },
        ],
    },
    vi: {
        name: 'Trí nhớ miễn dịch',
        passage: '04:12 đến 06:05',
        question: 'Vì sao lần thứ hai cơ thể phản ứng nhanh hơn?',
        lines: [
            { at: '03:40', text: 'Vắc-xin không chứa vi-rút còn hoạt động.' },
            { at: '04:12', text: 'Nó chỉ cho hệ miễn dịch thấy vi-rút trông thế nào.' },
            { at: '04:58', text: 'Phản ứng đầu tiên chậm, vì chưa có gì từng thấy hình dạng này.' },
            { at: '05:31', text: 'Sau đó một số tế bào ở lại và ghi nhớ nó.' },
            { at: '06:05', text: 'Nên lần sau, phản ứng bắt đầu gần như ngay.' },
            { at: '06:30', text: 'Đó cũng là lý do mũi nhắc lại có tác dụng.' },
        ],
    },
};

export const IMMUNE_SAMPLES: Record<Lang, Sample> = {
    en: { lang: 'en', session: build(EN, 'en'), questions: QUESTIONS.en, lesson: LESSON.en },
    vi: { lang: 'vi', session: build(VI, 'vi'), questions: QUESTIONS.vi, lesson: LESSON.vi },
};
