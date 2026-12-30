import { describe, expect, it } from 'vitest';
import type { AppNode } from '@/types/mindmap/mindmap.type';
import {
    connectedMindmap,
    createMindmapReplyReader,
    nodesOnTheWay,
    StreamedNode,
    toFlowMindmap,
} from '../liveMindmap';

const node = (id: string, parent?: string | null, label = `Topic ${id}`): StreamedNode => ({
    id,
    ...(parent === undefined ? {} : { parent }),
    position: { x: 0, y: 0 },
    data: { label, description: '', pageStartIndex: 1, pageEndIndex: 1, isRoot: id === 'root' },
});
const edge = (source: string, target: string) => ({ id: `e-${source}-${target}`, source, target });
const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe('reading a mind map reply while it is written', () => {
    const tricky = 'A "quoted" { brace } [list] \\ and } more';
    const map = {
        nodes: [node('root', null), node('a', 'root', tricky), node('b', 'a', 'Quang hợp 🌱')],
        edges: [edge('root', 'a'), edge('a', 'b')],
    };

    it.each([
        ['compact', JSON.stringify(map)],
        ['indented, in a code fence', '```json\n' + JSON.stringify(map, null, 2) + '\n```'],
        ['with words around it', 'Here is the map: ' + JSON.stringify(map) + ' Enjoy [it].'],
        ['with the edges first', JSON.stringify({ edges: map.edges, nodes: map.nodes })],
        ['with other keys', JSON.stringify({ title: 'nodes', meta: { nodes: [{ id: 'x' }] }, ...map })],
    ])('finds every node and edge whatever the pieces: %s', (_name, text) => {
        for (const size of [1, 7, text.length]) {
            const reader = createMindmapReplyReader();
            let found = reader.read('');
            for (let end = size; end < text.length + size; end += size) found = reader.read(text.slice(0, end));
            expect(found).toEqual(map);
        }
    });

    it('gives a node as soon as its closing brace has arrived, not before', () => {
        const text = JSON.stringify(map);
        const secondNodeEnds = text.indexOf(',{"id":"b"');
        const reader = createMindmapReplyReader();

        expect(ids(reader.read(text.slice(0, secondNodeEnds - 1)).nodes)).toEqual(['root']);
        expect(ids(reader.read(text.slice(0, secondNodeEnds)).nodes)).toEqual(['root', 'a']);
    });

    it('leaves out items that cannot be drawn', () => {
        const text = '{"nodes":[{"id":""},{"id":"a"},{"id":7,"data":{"label":"x"}}],"edges":[{"source":"a"}]}';
        expect(createMindmapReplyReader().read(text)).toEqual({ nodes: [], edges: [] });
        expect(createMindmapReplyReader().read('I cannot do that.')).toEqual({ nodes: [], edges: [] });
    });
});

describe('the part of a partial map that hangs together', () => {
    it('connects each node to the parent it names, before any edge has arrived', () => {
        const result = connectedMindmap({ nodes: [node('root', null), node('a', 'root'), node('b', 'a')], edges: [] });

        expect(ids(result.nodes)).toEqual(['root', 'a', 'b']);
        expect(result.edges.map(({ source, target }) => [source, target])).toEqual([
            ['root', 'a'],
            ['a', 'b'],
        ]);
    });

    it('gives a drawn edge the colour of its node, and prefers the edge the Provider wrote', () => {
        const a = node('a', 'root');
        a.data.color = '#A9DEF9';
        const nodes = [node('root', null), a];

        expect(connectedMindmap({ nodes, edges: [] }).edges).toEqual([
            { id: 'root-a', source: 'root', target: 'a', data: { color: '#A9DEF9' } },
        ]);
        expect(connectedMindmap({ nodes, edges: [edge('root', 'a')] }).edges).toEqual([edge('root', 'a')]);
    });

    it('holds a node back until its parent has arrived', () => {
        const early = [node('root', null), node('b', 'a')];
        expect(ids(connectedMindmap({ nodes: early, edges: [] }).nodes)).toEqual(['root']);
        expect(ids(connectedMindmap({ nodes: [...early, node('a', 'root')], edges: [] }).nodes)).toEqual([
            'root',
            'b',
            'a',
        ]);
    });

    it('waits for the edges when the Provider names no parents', () => {
        const nodes = [node('root'), node('a'), node('b')];
        expect(ids(connectedMindmap({ nodes, edges: [] }).nodes)).toEqual(['root']);
        expect(ids(connectedMindmap({ nodes, edges: [edge('root', 'a')] }).nodes)).toEqual(['root', 'a']);
    });

    it('uses the edge when the named parent does not exist', () => {
        const nodes = [node('root', null), node('a', 'nobody')];
        expect(ids(connectedMindmap({ nodes, edges: [edge('root', 'a')] }).nodes)).toEqual(['root', 'a']);
    });

    it('is a tree even when parents go in circles or ids repeat', () => {
        const nodes = [node('root', 'b'), node('a', 'b'), node('b', 'a'), node('c', 'root'), node('c', 'root')];
        const result = connectedMindmap({ nodes, edges: [edge('c', 'root'), edge('a', 'a')] });

        expect(ids(result.nodes)).toEqual(['root', 'c']);
        expect(result.edges).toHaveLength(1);
    });

    it('starts from the first node when none is marked as the root', () => {
        const nodes = [node('x', null), node('y', 'x')];
        expect(ids(connectedMindmap({ nodes, edges: [] }).nodes)).toEqual(['x', 'y']);
        expect(connectedMindmap({ nodes: [], edges: [] })).toEqual({ nodes: [], edges: [] });
    });
});

describe('the map as React Flow draws and saves it', () => {
    it('uses the app ids everywhere and does not keep the streamed parent', () => {
        const { nodes, edges } = toFlowMindmap(
            { nodes: [node('root', null), node('a', 'root')], edges: [edge('root', 'a'), edge('root', 'gone')] },
            (id) => `app-${id}`,
        );

        expect(nodes.map((n) => [n.id, n.data.nodeId, n.type])).toEqual([
            ['app-root', 'app-root', 'custom-react-flow-node'],
            ['app-a', 'app-a', 'custom-react-flow-node'],
        ]);
        expect(nodes.some((n) => 'parent' in n || 'parentId' in n)).toBe(false);
        expect(edges).toEqual([{ id: 'e-root-a', source: 'app-root', target: 'app-a', type: 'floating' }]);
    });

    it('has a node once when the Provider repeats it', () => {
        const nodes = [node('root', null), node('a', 'root', 'First'), node('a', 'root', 'Again')];
        const result = toFlowMindmap({ nodes, edges: [] }, (id) => id);
        expect(result.nodes.map((n) => n.data.label)).toEqual(['Topic root', 'First']);
    });

    it('moves nodes from where they were to their place, and puts new ones in place at once', () => {
        const at = (id: string, x: number) => ({ id, position: { x, y: 0 }, data: { nodeId: id, label: id } }) as AppNode;
        const x = (progress: number) =>
            nodesOnTheWay([at('a', 0)], [at('a', 100), at('new', 50)], progress).map((n) => n.position.x);

        expect(x(0)).toEqual([0, 50]);
        expect(x(0.5)[0]).toBeGreaterThan(50);
        expect(x(0.5)[1]).toBe(50);
        expect(x(1)).toEqual([100, 50]);
    });
});
