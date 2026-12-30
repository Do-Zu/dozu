import { describe, expect, it } from 'vitest';
import { validateMindmapReply } from '../validateMindmapReply';

const node = (id: string) => ({ id, position: { x: 0, y: 0 }, data: { label: id } });

describe('validateMindmapReply', () => {
    it('accepts a reply with nodes and edges and returns it as it is', () => {
        const reply = { nodes: [node('1'), node('2')], edges: [{ id: 'e1', source: '1', target: '2' }] };
        const result = validateMindmapReply(reply);
        expect(result.ok).toBe(true);
        expect(result.ok && result.data).toBe(reply);
    });

    it('accepts a single root node with no edges', () => {
        expect(validateMindmapReply({ nodes: [node('1')], edges: [] }).ok).toBe(true);
    });

    it.each([
        ['an array', [node('1')]],
        ['text', 'a mind map'],
        ['null', null],
        ['an object without edges', { nodes: [node('1')] }],
        ['an object without nodes', { edges: [] }],
        ['an object whose nodes is not a list', { nodes: node('1'), edges: [] }],
    ])('rejects %s, which would throw in the success handler', (_name, reply) => {
        expect(validateMindmapReply(reply as never).ok).toBe(false);
    });

    it('rejects a reply with no nodes', () => {
        const result = validateMindmapReply({ nodes: [], edges: [] });
        expect(result.ok).toBe(false);
        expect(!result.ok && String((result.error as Error).message)).toContain('no nodes');
    });

    it('rejects a node without an id and an edge without its ends', () => {
        expect(validateMindmapReply({ nodes: [{ data: { label: 'x' } }], edges: [] } as never).ok).toBe(false);
        expect(validateMindmapReply({ nodes: [node('1')], edges: [{ source: '1' }] } as never).ok).toBe(false);
    });

    const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target });

    it.each([
        ['back to an earlier node', [edge('1', '2'), edge('2', '3'), edge('3', '1')]],
        ['below the root', [edge('1', '2'), edge('2', '3'), edge('3', '2')]],
        ['from a node to itself', [edge('1', '2'), edge('2', '2')]],
    ])('rejects edges that lead %s, which node deletion cannot follow to an end', (_name, edges) => {
        const result = validateMindmapReply({ nodes: [node('1'), node('2'), node('3')], edges });
        expect(result.ok).toBe(false);
        expect(!result.ok && String((result.error as Error).message)).toContain('cycle');
    });

    it('accepts a node that two branches lead to', () => {
        const edges = [edge('1', '2'), edge('1', '3'), edge('2', '4'), edge('3', '4')];
        expect(validateMindmapReply({ nodes: ['1', '2', '3', '4'].map(node), edges }).ok).toBe(true);
    });
});
