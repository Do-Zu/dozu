import type { AppEdge, AppNode } from '@/types/mindmap/mindmap.type';
import type { GeneratedEdge, GeneratedNode } from '@/utils/mindmap/mindmapUtils';
import type { IGeneratedMindmapReply } from './validateMindmapReply';

/**
 * Turns a mind map reply that is still being written into a map that can be drawn. No React in here (the hook is
 * `useMindmapGeneration`).
 */

/** A node as the Provider writes it: with the id of the node it hangs from (`null` for the root). */
export type StreamedNode = GeneratedNode & { parent?: string | null };

export interface StreamedMindmap {
    nodes: StreamedNode[];
    edges: GeneratedEdge[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isNode = (value: unknown): value is StreamedNode =>
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id !== '' &&
    isRecord(value.data) &&
    typeof value.data.label === 'string';

const isEdge = (value: unknown): value is GeneratedEdge =>
    isRecord(value) && typeof value.source === 'string' && typeof value.target === 'string';

const parse = (json: string): unknown => {
    try {
        return JSON.parse(json);
    } catch {
        return null;
    }
};

/**
 * Reads the finished nodes and edges out of a partial `{ "nodes": [...], "edges": [...] }` reply. `read` takes the
 * whole reply so far and goes on from where it stopped, so every character is looked at once. A code fence or words
 * around the object are skipped. Use a new reader for each reply.
 */
export function createMindmapReplyReader() {
    const found: StreamedMindmap = { nodes: [], edges: [] };
    let at = 0;
    let depth = 0;
    let inString = false;
    let escaped = false;
    let stringStart = 0;
    /** The last string directly inside the outer object: the key of the array that follows it. */
    let key = '';
    let itemStart = -1;

    return {
        read(text: string): StreamedMindmap {
            for (; at < text.length; at++) {
                const char = text[at];

                if (inString) {
                    if (escaped) escaped = false;
                    else if (char === '\\') escaped = true;
                    else if (char === '"') {
                        inString = false;
                        if (depth === 1) key = text.slice(stringStart + 1, at);
                    }
                    continue;
                }

                if (depth === 0 && char !== '{') continue; // before or after the object

                if (char === '"') {
                    inString = true;
                    stringStart = at;
                } else if (char === '{' || char === '[') {
                    depth++;
                    // outer object, its array, the item
                    if (char === '{' && depth === 3) itemStart = at;
                } else if (char === '}' || char === ']') {
                    if (char === '}' && depth === 3 && itemStart !== -1) {
                        const item = parse(text.slice(itemStart, at + 1));
                        if (key === 'nodes' && isNode(item)) found.nodes.push(item);
                        if (key === 'edges' && isEdge(item)) found.edges.push(item);
                        itemStart = -1;
                    }
                    depth--;
                }
            }
            return found;
        },
    };
}

/**
 * The part of a partial map that hangs together: the root and every node with a way back to it, each once, in the
 * order they were written. A node says its parent itself; if it does not (or names one that does not exist), the edge
 * that leads to it does, once that has arrived. Until then the node is left out. The result is always a tree.
 */
export function connectedMindmap({ nodes, edges }: StreamedMindmap): IGeneratedMindmapReply {
    const byId = new Map<string, StreamedNode>();
    nodes.forEach((node) => {
        if (!byId.has(node.id)) byId.set(node.id, node);
    });
    const written = Array.from(byId.values());
    const root = written.find((node) => node.data.isRoot) ?? written[0];
    if (!root) return { nodes: [], edges: [] };

    const edgeTo = new Map<string, GeneratedEdge>();
    edges.forEach((edge) => {
        if (byId.has(edge.source) && edge.source !== edge.target && !edgeTo.has(edge.target)) {
            edgeTo.set(edge.target, edge);
        }
    });

    const childrenOf = new Map<string, StreamedNode[]>();
    const parentOf = new Map<string, string>();
    written.forEach((node) => {
        if (node === root) return;
        const named = typeof node.parent === 'string' && node.parent !== node.id && byId.has(node.parent);
        const parent = named ? (node.parent as string) : edgeTo.get(node.id)?.source;
        if (parent === undefined) return;
        parentOf.set(node.id, parent);
        childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), node]);
    });

    // Every node has at most one parent and the root has none, so this walk cannot go in circles.
    const reached = new Set([root.id]);
    const queue = [root.id];
    for (let i = 0; i < queue.length; ++i) {
        for (const child of childrenOf.get(queue[i]) ?? []) {
            reached.add(child.id);
            queue.push(child.id);
        }
    }

    const shown = written.filter((node) => reached.has(node.id));
    return {
        nodes: shown,
        edges: shown
            .filter((node) => node !== root)
            .map((node) => {
                const source = parentOf.get(node.id)!;
                const own = edgeTo.get(node.id);
                if (own?.source === source) return own;
                return {
                    id: `${source}-${node.id}`,
                    source,
                    target: node.id,
                    ...(node.data.color ? { data: { color: node.data.color } } : {}),
                };
            }),
    };
}

/**
 * The generated map as React Flow nodes and edges. `idFor` gives the id a node has in the app: asked again for the
 * same node it must answer the same, so a node stays the same one from its first appearance until it is saved.
 */
export function toFlowMindmap(
    { nodes, edges }: IGeneratedMindmapReply,
    idFor: (generatedId: string) => string,
): { nodes: AppNode[]; edges: AppEdge[] } {
    const known = new Set(nodes.map((node) => node.id));
    const once = nodes.filter((node, index) => nodes.findIndex((other) => other.id === node.id) === index);
    return {
        nodes: once.map((generated) => {
            // `parent` was only for drawing while the reply streams: the edges say it from here on.
            const { parent: _parent, ...node } = generated as StreamedNode;
            const id = idFor(node.id);
            return { ...node, id, data: { ...node.data, nodeId: id }, type: 'custom-react-flow-node' } as AppNode;
        }),
        edges: edges
            .filter((edge) => known.has(edge.source) && known.has(edge.target))
            .map(
                (edge) =>
                    ({ ...edge, source: idFor(edge.source), target: idFor(edge.target), type: 'floating' }) as AppEdge,
            ),
    };
}

/** `target`, moved back towards where its nodes are in `from`: 0 is there, 1 is in place. New nodes start in place. */
export function nodesOnTheWay(from: AppNode[], target: AppNode[], progress: number): AppNode[] {
    if (progress >= 1) return target;
    const eased = 1 - (1 - progress) ** 3;
    const start = new Map(from.map((node) => [node.id, node.position]));
    return target.map((node) => {
        const position = start.get(node.id);
        if (!position) return node;
        return {
            ...node,
            position: {
                x: position.x + (node.position.x - position.x) * eased,
                y: position.y + (node.position.y - position.y) * eased,
            },
        };
    });
}
