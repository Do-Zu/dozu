import type { ValidateGeneratedDataResult } from '@/hooks/generate/type';
import type { GeneratedEdge, GeneratedNode } from '@/utils/mindmap/mindmapUtils';

/** What the Local Service streams for `type: 'mindmap'`: the nodes and the edges, as the Provider wrote them. */
export interface IGeneratedMindmapReply {
    nodes: GeneratedNode[];
    edges: GeneratedEdge[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks the parsed reply before it replaces the mind map on screen. A reply that is not a `{ nodes, edges }` object
 * with at least one node ends the generation as an error the Learner can retry, instead of throwing inside the
 * success handler after the Provider has already been paid.
 */
export function validateMindmapReply<TRes = IGeneratedMindmapReply>(data: TRes): ValidateGeneratedDataResult<TRes> {
    const reply: unknown = data;
    if (!isRecord(reply) || !Array.isArray(reply.nodes) || !Array.isArray(reply.edges)) {
        return { ok: false, error: new Error('The mind map reply has no nodes and edges') };
    }
    if (reply.nodes.length === 0) {
        return { ok: false, error: new Error('The mind map reply has no nodes') };
    }
    const nodesAreValid = reply.nodes.every((node) => isRecord(node) && typeof node.id === 'string' && node.id !== '');
    const edgesAreValid = reply.edges.every(
        (edge) => isRecord(edge) && typeof edge.source === 'string' && typeof edge.target === 'string',
    );
    if (!nodesAreValid || !edgesAreValid) {
        return { ok: false, error: new Error('The mind map reply has a node or an edge that cannot be read') };
    }
    return { ok: true, data };
}
