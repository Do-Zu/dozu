import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { FeynmanEditor } from '../FeynmanEditor';

/** The editor itself needs a DOM; its `onUpdate` is what this checks. */
const tiptap = vi.hoisted(() => ({ config: null as any }));

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@tiptap/react', () => ({
    useEditor: (config: unknown) => {
        tiptap.config = config;
        return null;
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
});
