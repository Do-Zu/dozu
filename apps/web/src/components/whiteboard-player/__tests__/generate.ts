import type { Move, Session, Shape } from '../types';
import { SHAPES } from '../types';

/**
 * Sessions made up for the tests: any size, English or Vietnamese, with every move, only ever naming things that were
 * placed before. Not the AI's: just enough variety (long and short names, accents, many things in a step) to try the layout.
 */

const POOL = {
    en: ['Water', 'The river bank', 'Oxygen', 'Blood', 'A plate with thin filaments', 'Flow', 'Pressure', 'The outer coat', 'Memory', 'Cells that remember', 'Heat', 'Gravity pulls it down', 'Ice', 'Salt', 'A very long name that keeps on going for a while', 'Sun'],
    vi: ['Nước', 'Bờ sông phía ngoài', 'Ô-xi', 'Máu', 'Một phiến mỏng có nhiều sợi nhỏ', 'Dòng chảy', 'Áp suất', 'Lớp vỏ ngoài', 'Trí nhớ', 'Những tế bào còn ghi nhớ', 'Nhiệt', 'Trọng lực kéo nó xuống', 'Băng', 'Muối', 'Một cái tên rất dài cứ tiếp tục kéo dài mãi như thế', 'Mặt trời'],
};
const LABELS = { en: ['asks for', 'sends', 'then it', 'which makes', 'so these can run'], vi: ['yêu cầu', 'gửi', 'rồi nó', 'khiến cho', 'để những thứ này chạy'] };
const SAY = { en: 'The part of the idea that this sentence is about goes on the board now.', vi: 'Phần của ý tưởng mà câu này nói tới được đưa lên bảng ngay bây giờ.' };

/** A small, fixed random generator, so a failing session can be made again. */
const random = (seed: number) => {
    let s = seed >>> 0 || 1;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
};

export const generateSession = (lang: 'en' | 'vi', steps: number, perStep: number, seed = 1): Session => {
    const rand = random(seed);
    const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
    const pool = POOL[lang];
    const labels = LABELS[lang];
    let n = 0;
    const placed: { id: string; name: string }[] = [];
    const written: { id: string; text: string }[] = [];
    const cards: string[] = [];
    let turn = 0;
    const fresh = () => {
        n += 1;
        return { id: `t${n}`, name: `${pick(pool)} ${n}` };
    };
    const movesFor = (): Move[] => {
        const out: Move[] = [];
        const count = Math.floor(rand() * 3);
        for (let i = 0; i < count; i++) {
            turn += 1;
            const kind = turn % 9;
            if (kind === 0 || placed.length < 2) {
                const t = fresh();
                placed.push(t);
                const shape: Shape = SHAPES[turn % SHAPES.length];
                out.push({ type: 'place', id: t.id, shape, icon: shape === 'icon' ? 'book' : '', name: t.name });
            } else if (kind === 1) {
                const [a, b] = [placed[placed.length - 2], placed[placed.length - 1]];
                out.push({ type: 'connect', from: a.id, to: b.name, label: pick(labels), reads: 'a statement' });
            } else if (kind === 2) {
                const [a, b] = [pick(placed), placed[placed.length - 1]];
                if (a.id !== b.id) out.push({ type: 'send', from: a.name, to: b.id, what: pick(labels) });
            } else if (kind === 3) {
                const through = Array.from({ length: 3 + Math.floor(rand() * 5) }, (_, k) => `${pick(pool).split(' ')[0]} ${turn}.${k}`);
                out.push({ type: 'search', through, found: pick(through) });
            } else if (kind === 4) {
                const a = pick(placed);
                out.push({ type: 'keep', stay: [a.id], go: placed.length > 2 ? [placed[0].name] : [] });
            } else if (kind === 5) {
                const a = `${pick(pool)} A${turn}`;
                const b = `${pick(pool)} B${turn}`;
                cards.push(a, b);
                out.push({ type: 'compare', a, b, on: `${pick(pool)} ${turn}`, aShows: pick(pool), bShows: `${pick(pool)} ${pick(pool)}` });
            } else if (kind === 6) {
                const id = `w${turn}`;
                const text = ['an idea in words', '2x + 6 = 14', 'x = 8'][turn % 3] + ` ${pick(pool)}`;
                written.push({ id, text });
                out.push({ type: 'write', id, text, as: (['words', 'formula', 'numbers'] as const)[turn % 3] });
            } else if (kind === 7 && written.length) {
                const w = pick(written);
                out.push({ type: 'mark', id: w.id, words: w.text.split(' ').slice(0, 2).join(' ') });
            } else {
                const of = `${pick(pool)} picture ${turn}`;
                out.push({ type: 'picture', of, words: ['a', 'b'], shows: 'what it shows', kind: 'photo' });
                placed.push({ id: of, name: of });
            }
        }
        return out;
    };
    return {
        title: `Generated ${steps}x${perStep}`,
        steps: Array.from({ length: steps }, (_, s) => ({
            name: `${lang === 'en' ? 'Step' : 'Bước'} ${s + 1}`,
            sentences: Array.from({ length: perStep }, () => ({ say: SAY[lang], source: 'added' as const, at: '', moves: movesFor() })),
        })),
    };
};
