import { describe, expect, it } from 'vitest';
import type { BoardView, LearnerItem } from '@/components/whiteboard/types';
import { layoutBoard, partRects } from '@/components/whiteboard/layout';
import { askFactsOf } from '../boardFacts.utils';

const view: BoardView = {
    shape: 'map',
    question: 'q',
    parts: [
        { id: 'a', title: 'Driver', note: '', source: 'lesson', at: '12:10' },
        { id: 'b', title: '?', note: '', source: 'lesson', at: '' },
        { id: 'c', title: 'Tasks', note: '', source: 'lesson', at: '13:02' },
    ],
    links: [
        { from: 'a', to: 'b', label: 'then' },
        { from: 'b', to: 'c', label: 'next' },
    ],
    slotPartId: 'b',
};

const rects = partRects(layoutBoard(view), {});
const rectOf = (id: string) => rects.find((r) => r.id === id)!.rect;

describe('askFactsOf', () => {
    it('is empty when nothing is marked', () => {
        expect(askFactsOf(view, { items: [], moved: {}, selectedId: null })).toEqual({ circled: [], linked: [], notes: [] });
    });

    it('names a circled part and a part the learner linked, never the drawing', () => {
        const r = rectOf('c');
        const circle: LearnerItem = { id: 'i1', kind: 'ellipse', color: 'amber', x: r.x - 20, y: r.y - 20, w: r.w + 40, h: r.h + 40 };
        const a = rectOf('a');
        const arrow: LearnerItem = { id: 'i2', kind: 'arrow', color: 'ink', x1: a.x + a.w / 2, y1: a.y + a.h, x2: r.x + r.w / 2, y2: r.y };
        const facts = askFactsOf(view, { items: [circle, arrow], moved: {}, selectedId: null });
        expect(facts.circled).toEqual(['c']);
        expect(facts.linked).toEqual([['a', 'c']]);
        expect(JSON.stringify(facts)).not.toMatch(/points|x1|ellipse/);
    });

    it('sends typed notes with the part they are near, and caps them at ten', () => {
        const c = rectOf('c');
        const notes: LearnerItem[] = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, kind: 'text', color: 'blue', x: c.x + 5, y: c.y + c.h + 10, text: `note ${i}` }));
        const facts = askFactsOf(view, { items: notes, moved: {}, selectedId: null });
        expect(facts.notes).toHaveLength(10);
        expect(facts.notes[0]).toEqual({ text: 'note 0', near: 'c' });
    });

    it('leaves a note far from every part without a place', () => {
        const far: LearnerItem = { id: 't', kind: 'text', color: 'ink', x: 5000, y: 5000, text: 'where do these run??' };
        expect(askFactsOf(view, { items: [far], moved: {}, selectedId: null }).notes).toEqual([{ text: 'where do these run??' }]);
    });

    it('uses the part asked about, else the selected tutor part, and ignores a selected item of the learner', () => {
        expect(askFactsOf(view, { items: [], moved: {}, selectedId: 'a' }).selectedPartId).toBe('a');
        expect(askFactsOf(view, { items: [], moved: {}, selectedId: 'a' }, 'c').selectedPartId).toBe('c');
        expect(askFactsOf(view, { items: [], moved: {}, selectedId: 'item-1' }).selectedPartId).toBeUndefined();
        expect(askFactsOf(view, { items: [], moved: {}, selectedId: null }, 'nope').selectedPartId).toBeUndefined();
    });
});
