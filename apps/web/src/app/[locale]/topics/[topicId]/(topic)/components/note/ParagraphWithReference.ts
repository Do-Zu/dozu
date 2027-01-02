import { Paragraph } from '@tiptap/extension-paragraph';
import { ReactNodeViewRenderer } from '@tiptap/react';
import ReferenceNodeView from './ReferenceNodeView';

/**
 * Custom Paragraph extension that preserves data-reference attribute
 * and renders a React NodeView with tooltip for referenced paragraphs.
 */
export const ParagraphWithReference = Paragraph.extend({
    addAttributes() {
        return {
            dataReference: {
                default: null,
                // Enter at the end of a referenced line starts a plain one, not a second chip
                keepOnSplit: false,
                parseHTML: (element: HTMLElement) => element.getAttribute('data-reference'),
                // eslint-disable-next-line @typescript-eslint/naming-convention
                renderHTML: (attributes: Record<string, unknown>) => {
                    if (!attributes.dataReference) {
                        return {};
                    }
                    // eslint-disable-next-line @typescript-eslint/naming-convention
                    return { 'data-reference': attributes.dataReference };
                },
            },
        };
    },

    addKeyboardShortcuts() {
        return {
            ...this.parent?.(),
            // Enter before a referenced line opens a plain one above it: splitting would put a chip on the empty line
            Enter: () => {
                const { $from, empty } = this.editor.state.selection;
                if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== this.name) return false;
                if (!$from.parent.attrs.dataReference || !$from.parent.content.size) return false;
                return this.editor.commands.insertContentAt(
                    $from.before(),
                    { type: this.name },
                    { updateSelection: false },
                );
            },
        };
    },

    addNodeView() {
        return ReactNodeViewRenderer(ReferenceNodeView);
    },
});
