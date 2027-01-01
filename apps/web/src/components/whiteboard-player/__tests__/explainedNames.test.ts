import { describe, expect, it } from 'vitest';
import { layoutArriving } from '../arrivingLayout';
import type { Move, Session } from '../types';

/** What the Local Service hands over for an explanation: the things a search looks through and a comparison sets side by side are named by their labels, not by the ids the AI wrote. */
const say = (text: string, ...moves: Move[]) => ({ say: text, source: 'added' as const, at: '', moves });
const session = (twin: boolean): Session => ({
    title: 'Two things of one name',
    steps: [
        {
            name: 'The things',
            sentences: [
                say('First.', { type: 'place', id: 'a1', shape: 'circle', name: 'Blood' }),
                say('Second.', { type: 'place', id: 'a2', shape: 'box', name: twin ? 'Blood (2)' : 'Plasma' }),
                say('Third.', { type: 'place', id: 'a3', shape: 'box', name: 'Heart' }),
                say('Fourth.', { type: 'search', through: ['Blood', twin ? 'Blood (2)' : 'Plasma', 'Heart'], found: twin ? 'Blood (2)' : 'Plasma' }),
            ],
        },
        {
            name: 'Then',
            sentences: [
                // a later move names the things by their ids, which must reach the things, not the chips that were drawn for the search
                say('Fifth.', { type: 'connect', from: 'a1', to: 'a2', label: 'feeds', reads: 'Blood feeds the second one' }),
                say('Sixth.', { type: 'compare', a: 'Blood', b: twin ? 'Blood (2)' : 'Plasma', on: 'what they carry', aShows: 'x', bShows: 'y' }),
                say('Seventh.', { type: 'send', from: 'a2', to: 'a3', what: 'a pulse' }),
            ],
        },
    ],
});

const IDS = ['a1', 'a2', 'a3'];

describe.each([false, true])('a session whose search and comparison are named by labels (two things of one name: %s)', (twin) => {
    const layout = layoutArriving(session(twin));

    it('has nothing wrong with it', () => {
        expect(layout.issues).toEqual([]);
    });

    it('shows no id in any label: not in the things, the strip, the chips nor the cards of the comparison', () => {
        const shown: string[] = [];
        for (const node of layout.nodes) {
            shown.push(node.label);
            if (node.kind === 'strip') shown.push(...node.chips.map((c) => c.label));
            if (node.kind === 'compare') shown.push(...node.cards.map((c) => c.name));
        }
        shown.push(...Object.values(layout.targets).map((t) => t.label));
        expect(shown.filter((text) => IDS.includes(text))).toEqual([]);
    });

    it('names the one that was found, and only that chip', () => {
        const strip = layout.nodes.find((n) => n.kind === 'strip');
        expect(strip?.kind === 'strip' && strip.chips.map((c) => c.label)).toEqual(['Blood', twin ? 'Blood (2)' : 'Plasma', 'Heart']);
        expect(strip?.kind === 'strip' && strip.chips.findIndex((c) => c.id === strip.found)).toBe(1);
    });

    it('sends a later move named by ids to the things placed, not to a chip or a card', () => {
        const thing = (id: string) => layout.targets[id]?.node;
        expect(layout.edges.map((e) => [layout.targets[e.from]?.node, layout.targets[e.to]?.node])).toEqual([['a1', 'a2'], ['a2', 'a3']]);
        expect([thing('a1'), thing('a2'), thing('a3')]).toEqual(['a1', 'a2', 'a3']);
        expect(layout.refs.a2).toBe('a2');
    });

    it('sets the two sides of the comparison as the two things it names', () => {
        const compare = layout.nodes.find((n) => n.kind === 'compare');
        expect(compare?.kind === 'compare' && compare.cards.map((c) => c.name)).toEqual(['Blood', twin ? 'Blood (2)' : 'Plasma']);
    });
});
