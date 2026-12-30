import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { FeynmanEditor } from '../FeynmanEditor';

/** The editor itself needs a DOM; what this checks is how the component drives it. */
const tiptap = vi.hoisted(() => ({ config: null as any, editor: null as any }));

// The server renderer runs no effect: run them as they are declared, so the sync with `value` can be checked
vi.mock('react', async (importOriginal) => ({
    ...(await importOriginal<typeof import('react')>()),
    useEffect: (effect: () => void) => void effect(),
}));

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@tiptap/react', () => ({
    useEditor: (config: unknown) => {
        tiptap.config = config;
        return tiptap.editor;
    },
    useEditorState: () => null,
    EditorContent: () => null,
}));
vi.mock('../MenuEditorBar', () => ({ default: () => null }));

describe('the Feynman editor', () => {
    it('hands every change to the page, so text past the limit is never dropped without a word', () => {
        const onChange = vi.fn();
        renderToStaticMarkup(
            createElement(FeynmanEditor, { value: '', onChange, onChangeHtml: vi.fn(), maxLength: 10 }),
        );
        const html = '<p>more than ten characters</p>';

        tiptap.config.onUpdate({ editor: { getText: () => 'more than ten characters', getHTML: () => html } });

        expect(onChange).toHaveBeenCalledWith(html, expect.any(Array));
    });

    it('leaves the content alone while it already is the value, so a typed space and the cursor are kept', () => {
        const html = '<p>one </p>';
        const setContent = vi.fn();
        tiptap.editor = {
            getHTML: () => html,
            getText: () => 'one ',
            commands: { setContent },
            extensionManager: { extensions: [] },
            state: { tr: { setMeta: vi.fn() } },
            view: { dispatch: vi.fn() },
        };

        renderToStaticMarkup(createElement(FeynmanEditor, { value: html, onChange: vi.fn(), onChangeHtml: vi.fn() }));

        expect(setContent).not.toHaveBeenCalled();
    });
});
