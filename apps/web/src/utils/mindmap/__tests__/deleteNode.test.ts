import { describe, expect, it, vi } from 'vitest';
import type { AppEdge, AppNode } from '@/types/mindmap/mindmap.type';
import { deleteNode } from '../mindmapUtils';

const node = (id: string, isRoot = false): AppNode => ({
    id,
    position: { x: 0, y: 0 },
    data: { nodeId: id, label: id, isRoot },
});
const edge = (source: string, target: string): AppEdge => ({ id: `${source}-${target}`, source, target });

/** Deletes a node the way the screen does, and says what is left. */
function deleted(nodeId: string, ids: string[], edges: AppEdge[]) {
    let nodes = ids.map((id, index) => node(id, index === 0));
    let left = edges;
    deleteNode({
        nodeId,
        nodes,
        edges,
        setNodes: (update) => {
            nodes = typeof update === 'function' ? update(nodes) : update;
        },
        setEdges: (update) => {
            left = typeof update === 'function' ? update(left) : update;
        },
    });
    return { nodes: nodes.map((n) => n.id), edges: left.map((e) => e.id) };
}

vi.spyOn(console, 'log').mockImplementation(() => undefined);

describe('deleting a mind map node', () => {
    it('takes the branch under the node with it', () => {
        const result = deleted('a', ['root', 'a', 'b', 'c'], [edge('root', 'a'), edge('a', 'b'), edge('root', 'c')]);

        expect(result).toEqual({ nodes: ['root', 'c'], edges: ['root-c'] });
    });

    it('ends on a map that already has a cycle', () => {
        const edges = [edge('root', 'a'), edge('a', 'b'), edge('b', 'c'), edge('c', 'a')];

        const result = deleted('a', ['root', 'a', 'b', 'c'], edges);

        expect(result).toEqual({ nodes: ['root'], edges: [] });
    });

    it('keeps the nodes above the deleted one when an edge leads back to them', () => {
        const edges = [edge('root', 'a'), edge('a', 'b'), edge('b', 'c'), edge('c', 'root')];

        const result = deleted('b', ['root', 'a', 'b', 'c'], edges);

        expect(result).toEqual({ nodes: ['root', 'a'], edges: ['root-a'] });
    });
});
