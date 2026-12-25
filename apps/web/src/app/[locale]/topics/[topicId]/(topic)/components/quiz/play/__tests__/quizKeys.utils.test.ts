import { describe, expect, it } from 'vitest';
import { IQuizKeyPress, quizKeyAction } from '../quizKeys.utils';
import { blank, free, question, setup } from './quizSession.fakes';
import { INextQuestion } from '../quizPlay.types';

const press = (key: string, patch: Partial<IQuizKeyPress> = {}): IQuizKeyPress => ({
    key,
    inTextField: false,
    onControl: false,
    overlayOpen: false,
    modifiers: false,
    ...patch,
});

async function on(first: INextQuestion) {
    const context = setup([first, question(2)]);
    await context.session.start();
    const action = (key: string, patch: Partial<IQuizKeyPress> = {}) =>
        quizKeyAction(press(key, patch), context.session.getSnapshot());
    return { ...context, action };
}

describe('the keys of the quiz', () => {
    it('choose by the number shown, which is not the index once blanks are skipped', async () => {
        const { action } = await on(question(1));

        expect(action('1')).toEqual({ type: 'choose', index: 0 });
        expect(action('3')).toEqual({ type: 'choose', index: 3 });
        expect(action('4')).toBeNull();
        expect(action('0')).toBeNull();
    });

    it('ask for the hint with H, once', async () => {
        const { action, session } = await on(question(1));
        expect(action('h')).toEqual({ type: 'hint' });
        expect(action('H')).toEqual({ type: 'hint' });

        session.showHint();

        expect(action('h')).toBeNull();
    });

    it('have no hint to show on a question without one', async () => {
        const { action } = await on(question(1, { hint: null }));

        expect(action('h')).toBeNull();
    });

    it('move on with Enter only after an answer, and no longer choose', async () => {
        const { action, session } = await on(question(1));
        expect(action('Enter')).toBeNull();

        session.choose(1);

        expect(action('Enter')).toEqual({ type: 'next' });
        expect(action('1')).toBeNull();
    });

    it('do nothing on an earlier question but move on', async () => {
        const { action, session } = await on(question(1));
        session.choose(1);
        session.next();
        session.back();

        expect(action('Enter')).toEqual({ type: 'next' });
        expect(action('1')).toBeNull();
    });

    it.each([blank(1), free(1)])('check what was typed with Enter (%#)', async (first) => {
        const { action, session } = await on(first);
        expect(action('Enter', { inTextField: true })).toBeNull();

        session.setDraft('mine');

        expect(action('Enter', { inTextField: true })).toEqual({ type: 'check' });
        expect(action('1', { inTextField: true })).toBeNull();
        expect(action('1')).toBeNull();
        expect(action('h', { inTextField: true })).toBeNull();
    });

    it('leave Shift+Enter to make a new line', async () => {
        const { action, session } = await on(free(1));
        session.setDraft('mine');

        expect(action('Enter', { inTextField: true, modifiers: true })).toBeNull();
    });

    it('leave Enter to a focused button or link', async () => {
        const { action, session } = await on(question(1));
        session.choose(1);

        expect(action('Enter', { onControl: true })).toBeNull();
    });

    it.each([{ overlayOpen: true }, { modifiers: true }])('do nothing with %o', async (patch) => {
        const { action, session } = await on(question(1));

        expect(action('1', patch)).toBeNull();
        expect(action('h', patch)).toBeNull();
        session.choose(1);
        expect(action('Enter', patch)).toBeNull();
    });

    it('do nothing outside a question', () => {
        const { session } = setup();

        expect(quizKeyAction(press('Enter'), session.getSnapshot())).toBeNull();
    });
});
