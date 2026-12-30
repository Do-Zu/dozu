import { useCallback, useEffect, useRef, useState } from 'react';
import { useNodesState, useReactFlow } from '@xyflow/react';
import { v4 as uuidv4 } from 'uuid';
import {
    connectedMindmap,
    createMindmapReplyReader,
    nodesOnTheWay,
    toFlowMindmap,
} from '@/app/[locale]/mindmap/utils/liveMindmap';
import { IGeneratedMindmapReply, validateMindmapReply } from '@/app/[locale]/mindmap/utils/validateMindmapReply';
import { radialLayoutElkOptions } from '@/app/[locale]/mindmap/constants';
import useGenerateStream, { GenerateStreamError } from '@/hooks/generate/useGenerateStream';
import { useGenerateErrorNotice } from '@/hooks/generate/useGenerateErrorNotice';
import type { IGenerateOptions } from '@/hooks/generate/type';
import { AppEdge, AppNode } from '@/types/mindmap/mindmap.type';
import { getLayoutedElements } from '@/utils/mindmap/mindmapUtils';

/**
 * `running` from the request until the finished map is handed over; `partial` when it stopped or failed with something
 * worth keeping on screen; `failed` when it failed with nothing.
 */
export type MindmapGenerationPhase = 'idle' | 'running' | 'partial' | 'failed';

interface Options {
    /** The finished map, or the part of it the Learner kept, laid out. It is not saved yet. */
    onGenerated: (map: { nodes: AppNode[]; edges: AppEdge[] }) => void;
    /** False while the canvas is out of sight: the view cannot be fitted to it then. */
    shown: boolean;
}

const MOVE_MS = 400;
/** A root alone is not a map worth keeping. */
const MIN_NODES_TO_KEEP = 2;
/** The size the layout gives every node. */
const NODE_SIZE = { width: 300, height: 100 };
/** The view is never closer than what shows this much of the canvas. */
const MIN_VIEW = { width: 1000, height: 600 };

const EMPTY_MAP: IGeneratedMindmapReply = { nodes: [], edges: [] };

/** All that belongs to one request. A new request gets a new one, so nothing late can touch the wrong map. */
function newSession() {
    const ids = new Map<string, string>();
    return {
        reader: createMindmapReplyReader(),
        map: EMPTY_MAP,
        drawing: 0,
        idFor(generatedId: string) {
            const id = ids.get(generatedId) ?? uuidv4();
            ids.set(generatedId, id);
            return id;
        },
    };
}
type Session = ReturnType<typeof newSession>;

/** React Flow hides a node until it is measured: hand the sizes it already knows on to the new node objects. */
function withKnownSizes(known: AppNode[], nodes: AppNode[]): AppNode[] {
    const sizes = new Map(known.map((node) => [node.id, node.measured]));
    return nodes.map((node) => ({ ...node, measured: sizes.get(node.id) ?? node.measured }));
}

function viewOf(nodes: AppNode[]) {
    const left = Math.min(...nodes.map((node) => node.position.x));
    const top = Math.min(...nodes.map((node) => node.position.y));
    const mapWidth = Math.max(...nodes.map((node) => node.position.x)) + NODE_SIZE.width - left;
    const mapHeight = Math.max(...nodes.map((node) => node.position.y)) + NODE_SIZE.height - top;
    const width = Math.max(mapWidth, MIN_VIEW.width);
    const height = Math.max(mapHeight, MIN_VIEW.height);
    return { x: left - (width - mapWidth) / 2, y: top - (height - mapHeight) / 2, width, height };
}

/**
 * Generates a mind map and draws it while the AI writes it. The growing map is kept here, apart from the lesson's own
 * mind map, which changes only through `onGenerated`: when the reply is complete, or when the Learner keeps the part
 * that arrived before a stop or a failure.
 */
export function useMindmapGeneration({ onGenerated, shown }: Options) {
    const { fitBounds } = useReactFlow();
    const notifyError = useGenerateErrorNotice();

    const [phase, setPhase] = useState<MindmapGenerationPhase>('idle');
    const [error, setError] = useState<GenerateStreamError | null>(null);
    const [count, setCount] = useState(0);
    const [nodes, setNodes, onNodesChange] = useNodesState<AppNode>([]);
    const [edges, setEdges] = useState<AppEdge[]>([]);

    const session = useRef<Session>(newSession());
    const frame = useRef(0);
    const target = useRef<AppNode[]>([]);
    /** The view follows the map until the Learner moves it. */
    const following = useRef(true);
    const latest = useRef({ nodes, shown, onGenerated });
    useEffect(() => {
        latest.current = { nodes, shown, onGenerated };
    });

    const follow = useCallback(() => {
        if (!following.current || !latest.current.shown || target.current.length === 0) return;
        void fitBounds(viewOf(target.current), { duration: MOVE_MS, padding: 0.1 });
    }, [fitBounds]);

    // The map may have grown while its tab was out of sight.
    useEffect(() => {
        if (shown) follow();
    }, [shown, follow]);

    /** Forgets the map being drawn, and everything still under way for it. */
    const clear = () => {
        session.current = newSession();
        cancelAnimationFrame(frame.current);
        target.current = [];
        following.current = true;
        setNodes([]);
        setEdges([]);
        setCount(0);
        setError(null);
    };

    useEffect(
        () => () => {
            session.current = newSession();
            cancelAnimationFrame(frame.current);
        },
        [],
    );

    const layout = (of: Session, map: IGeneratedMindmapReply) => {
        const flow = toFlowMindmap(map, of.idFor);
        return getLayoutedElements(flow.nodes, flow.edges, radialLayoutElkOptions);
    };

    const draw = async (of: Session) => {
        const drawing = ++of.drawing;
        const next = await layout(of, of.map);
        if (session.current !== of || of.drawing !== drawing) return; // stopped being wanted, or a newer one is coming

        cancelAnimationFrame(frame.current);
        const from = latest.current.nodes;
        target.current = next.nodes;
        setEdges(next.edges);
        setCount(next.nodes.length);
        follow();

        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const start = performance.now();
        const move = (now: number) => {
            const progress = still ? 1 : Math.min(1, Math.max(0, now - start) / MOVE_MS);
            setNodes((known) => withKnownSizes(known, nodesOnTheWay(from, next.nodes, progress)));
            if (progress < 1) frame.current = requestAnimationFrame(move);
        };
        move(start);
    };

    /** Hands the map over to the lesson. */
    const finish = async (map: IGeneratedMindmapReply) => {
        const of = session.current;
        of.drawing++; // no drawing after this one
        const next = await layout(of, map);
        if (session.current !== of) return;

        const known = latest.current.nodes;
        clear();
        setPhase('idle');
        latest.current.onGenerated({ nodes: withKnownSizes(known, next.nodes), edges: next.edges });
    };

    /** The reply ended early: leave what arrived on screen if it is worth something. */
    const endEarly = (withNothing: MindmapGenerationPhase, reason: GenerateStreamError | null) => {
        if (session.current.map.nodes.length >= MIN_NODES_TO_KEEP) {
            setPhase('partial');
        } else {
            clear();
            setPhase(withNothing);
        }
        setError(reason);
    };

    const stream = useGenerateStream<IGeneratedMindmapReply>({
        notifyOnError: false,
        validateGeneratedData: validateMindmapReply,
        onChunk: (_delta, text) => {
            const of = session.current;
            const map = connectedMindmap(of.reader.read(text));
            if (map.nodes.length === of.map.nodes.length) return;
            of.map = map;
            void draw(of);
        },
        onSuccess: (reply) => void finish(reply),
        onStop: () => endEarly('idle', null),
        onError: (reason) => {
            endEarly('failed', reason);
            // The screen explains the failure itself; these two also have somewhere to send the Learner.
            if (reason.code === 'no_provider' || reason.code === 'signin_required') notifyError(reason);
        },
    });

    const begin = () => {
        clear();
        setPhase('running');
    };

    return {
        phase,
        /** Why it failed, in `partial` and `failed`. `null` in `partial` when the Learner stopped it. */
        error,
        /** How many topics are drawn. */
        count,
        /** The map so far, to draw instead of the lesson's own; empty until the first topic has arrived. */
        nodes,
        edges,
        onNodesChange,
        /** The Learner moved the view: leave it where they put it. */
        stopFollowing: () => {
            following.current = false;
        },
        start: (content: string, options: IGenerateOptions) => {
            begin();
            void stream.execute({ content, type: 'mindmap', options });
        },
        /** One new request, which the Provider may charge for. */
        retry: () => {
            begin();
            void stream.retry();
        },
        stop: stream.stop,
        keep: () => void finish(session.current.map),
        discard: () => {
            clear();
            setPhase('idle');
        },
    };
}
