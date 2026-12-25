import { describe, expect, it } from 'vitest';
import { IScopeElement, KeyOrigin, keyOrigin, quizHasKeys } from '../quizKeyScope.utils';

/** A page as the rule sees it: each element knows its parent and its attributes. */
class Node implements IScopeElement {
    constructor(
        readonly parent: Node | null,
        readonly attributes: Record<string, string> = {},
    ) {}

    get id() {
        return this.attributes.id ?? '';
    }

    contains(other: Node | null): boolean {
        return !!other && (other === this || this.contains(other.parent));
    }

    closest(selector: string): Node | null {
        const [, name, value] = /^\[([\w-]+)="(.*)"\]$/.exec(selector)!;
        return this.attributes[name] === value ? this : (this.parent?.closest(selector) ?? null);
    }
}

const page = new Node(null);
const tab = new Node(page, { role: 'tab', 'aria-controls': 'quiz-panel' });
const tabIcon = new Node(tab);
const otherTab = new Node(page, { role: 'tab', 'aria-controls': 'note-panel' });
const panel = new Node(page, { role: 'tabpanel', id: 'quiz-panel' });
const quiz = new Node(panel);
const choice = new Node(quiz);
const material = new Node(page);
const materialField = new Node(material);

describe('where a key press comes from', () => {
    it.each<[string, Node | null, KeyOrigin]>([
        ['a choice', choice, 'quiz'],
        ['the quiz itself', quiz, 'quiz'],
        ['the page, with nothing focused', page, 'around'],
        ['the panel the quiz is in', panel, 'around'],
        ['the button of the Quiz tab', tab, 'around'],
        ['the icon on that button', tabIcon, 'around'],
        ['no element at all', null, 'around'],
        ['the button of another tab', otherTab, 'elsewhere'],
        ["a field in the lesson's material", materialField, 'elsewhere'],
    ])('is read from %s', (_, target, origin) => {
        expect(keyOrigin(target, quiz)).toBe(origin);
    });
});

describe('whose keys they are', () => {
    it('are the quiz’s from inside it, whatever was pressed before', () => {
        expect(quizHasKeys('quiz', false)).toBe(true);
    });

    it('are the quiz’s with nothing focused, right after the tab opens', () => {
        expect(quizHasKeys('around', true)).toBe(true);
    });

    it('are not the quiz’s after a press somewhere else that focused nothing', () => {
        expect(quizHasKeys('around', false)).toBe(false);
    });

    it('are never the quiz’s from a field or a button elsewhere', () => {
        expect(quizHasKeys('elsewhere', true)).toBe(false);
    });
});
