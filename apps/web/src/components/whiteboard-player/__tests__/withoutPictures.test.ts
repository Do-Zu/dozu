import { describe, expect, it } from 'vitest';
import { visibleRect, type Viewport } from '../camera';
import { makeTimeline } from '../engine';
import { contains, inflate } from '../geometry';
import { layoutSession } from '../layout';
import { boardAt } from '../scene';
import { framed, tutorCamera } from '../tutorCamera';
import type { Session } from '../types';
import { check } from './promises';
import { RECORDED } from './recorded';

/** What the Local Service hands over in the trial: it looks up no pictures, so a sentence that had a picture move has none. */
const withoutPictures = (session: Session): Session => ({
    ...session,
    steps: session.steps.map((step) => ({ ...step, sentences: step.sentences.map((s) => ({ ...s, moves: s.moves.filter((m) => m.type !== 'picture') })) })),
});

const vp: Viewport = { w: 632, h: 512, top: 36, bottom: 96, left: 12, right: 12 };

describe('sessions whose picture sentences have no move', () => {
    const withPictures = RECORDED.filter((r) => r.session.steps.some((s) => s.sentences.some((x) => x.moves.some((m) => m.type === 'picture'))));

    it('has recorded sessions with pictures to try', () => {
        expect(withPictures.length).toBeGreaterThan(0);
    });

    it.each(withPictures.map((r) => [r.id, r] as const))('%s: has no picture on the board, and the layout keeps its promises', (_id, rec) => {
        const layout = layoutSession(withoutPictures(rec.session), { careful: true });
        expect(layout.nodes.some((n) => n.kind === 'picture')).toBe(false);
        check(layout);
    });

    it.each(withPictures.map((r) => [r.id, r] as const))('%s: the camera keeps what is told in view at every sentence, also where a sentence has no move', (_id, rec) => {
        const session = withoutPictures(rec.session);
        const layout = layoutSession(session, { careful: true, rowWidth: 720 });
        const tl = makeTimeline(session);
        for (const flat of tl.sentences) {
            const scene = boardAt(session, layout, { g: flat.g, shown: flat.words.length, calm: false }, tl);
            const camera = tutorCamera({ layout, scene, phase: 'telling', viewport: vp });
            const seen = inflate(visibleRect(camera, vp), 1);
            for (const rect of framed({ layout, scene, phase: 'telling' }, vp)) expect(contains(seen, rect), `sentence ${flat.g + 1}`).toBe(true);
        }
    });
});
