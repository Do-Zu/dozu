import { makeTimeline, moveTimes, type Position, type Timeline } from './engine';
import { union, type Rect } from './geometry';
import { normalise, type SceneLayout } from './layout';
import type { Move, Session } from './types';

/**
 * The board at a moment: which things are there, which are new, which are dimmed or gone, what is being looked at, and
 * where the camera should look. It is a pure function of the session, its layout and the position, and of nothing
 * else: jumping to a step, telling it again and reopening the session at a place all give the same board. Animation is
 * what a thing does when it first appears here (`entering`); the board itself does not remember how it got there.
 */

export interface NodeView {
    /** Just appeared in the sentence being told: it plays its entrance. */
    entering: boolean;
    /** Not what is being told: shown dimmed. */
    dim: boolean;
    /** Let go: faded, but still there. */
    faded: boolean;
    /** Said to stay. */
    kept: boolean;
}

export interface EdgeView {
    id: string;
    entering: boolean;
    dim: boolean;
}

export interface StripView {
    /** Which chip the light is on (while looking). */
    scan: number;
    /** The looking is over. */
    done: boolean;
}

export interface MarkView {
    /** The thing, chip or side of a comparison whose text is marked. */
    target: string;
    words: string;
    /** It is being drawn now. */
    entering: boolean;
}

export interface SceneState {
    nodes: Record<string, NodeView>;
    /** Arrows that are drawn. */
    edges: EdgeView[];
    /** Sendings in progress: the thing travelling along the way of an arrow. */
    sends: string[];
    strips: Record<string, StripView>;
    marks: MarkView[];
    /** Chips and sides of comparisons that were let go. */
    faded: string[];
    kept: string[];
    /** A picture that is opening large: it is not yet in its place. */
    pictureOpen?: string;
    /** The things the tutor is on, in the order they were named. */
    focus: string[];
    /** Where the focus is on the board: the things told about. Empty when the tutor is calm. */
    focusRects: Rect[];
    /** The arrows of the sentence, each with its label: framed with the things when they fit with them. Empty when the tutor is calm. */
    focusArrows: Rect[];
    /**
     * What the step being told, or the step that just ended, has put on the board, oldest first: each thing its
     * moves touch. The camera frames the newest of these when the tutor is calm, with the arrows (`recentArrows`) that fit.
     */
    recent: Rect[];
    recentArrows: Rect[];
    /** The lesson place of the sentence being told, or the last one told when the step has ended; empty for what the AI adds. */
    litAt: string;
}

export const emptyScene = (): SceneState => ({ nodes: {}, edges: [], sends: [], strips: {}, marks: [], faded: [], kept: [], focus: [], focusRects: [], focusArrows: [], recent: [], recentArrows: [], litAt: '' });

/** The id of what a name points at, in a layout. */
const find = (layout: SceneLayout, ref: string): string | undefined => layout.refs[normalise(ref)] ?? (layout.targets[ref] ? ref : undefined);

/** The things a move is about, as ids of things (not of chips or sides of comparisons). */
const touched = (layout: SceneLayout, move: Move, m: number, g: number): string[] => {
    const node = (ref: string): string[] => {
        const id = find(layout, ref);
        return id ? [layout.targets[id].node] : [];
    };
    switch (move.type) {
        case 'place':
            return node(move.id);
        case 'picture':
            return node(move.of);
        case 'connect':
        case 'send':
            return [...node(move.from), ...node(move.to)];
        case 'keep':
            return [...move.stay, ...move.go].flatMap(node);
        case 'search':
            // inside a box, the box is what the camera looks at
            return layout.nodes.filter((n) => n.first.g === g && n.first.move === m).map((n) => (n.kind === 'strip' && n.host) || n.id);
        case 'compare':
            return layout.nodes.filter((n) => n.first.g === g && n.first.move === m).map((n) => n.id);
        case 'write':
        case 'mark':
            return node(move.id);
    }
};

/** Whether each node, and its position, depends on the session only through `layout`; a timeline may be given to save making it again. */
export const boardAt = (session: Session, layout: SceneLayout, position: Position, timeline: Timeline = makeTimeline(session)): SceneState => {
    const scene = emptyScene();
    if (position.g < 0 || timeline.sentences.length === 0) return scene;
    const nodeIds = new Set(layout.nodes.map((n) => n.id));
    const shownNodes = new Map<string, NodeView>();
    const edgeView = new Map<string, EdgeView>();
    const nodeAt = (id: string): NodeView => {
        let v = shownNodes.get(id);
        if (!v) {
            v = { entering: false, dim: false, faded: false, kept: false };
            shownNodes.set(id, v);
        }
        return v;
    };
    const current = position.g;
    let focus: string[] = [];
    const focusEdges: string[] = [];
    let lastFocus: string[] = [];
    const stepFirst = timeline.steps[timeline.sentences[current].step].first;
    const recentRects: Rect[] = [];
    const recentArrows: Rect[] = [];

    for (let g = 0; g <= current; g++) {
        const flat = timeline.sentences[g];
        const times = moveTimes(flat.words.length, flat.sentence.moves);
        const now = g === current && !position.calm;
        const sentenceFocus: string[] = [];
        const sentenceEdges: string[] = [];
        flat.sentence.moves.forEach((move, m) => {
            const t = times[m];
            const started = !now || position.shown >= t.start;
            if (!started) {
                // the camera goes to what is about to appear
                sentenceFocus.push(...touched(layout, move, m, g));
                return;
            }
            const active = now;
            const landed = t.land === undefined || !now || position.shown >= t.land;
            sentenceFocus.push(...touched(layout, move, m, g));
            switch (move.type) {
                case 'place':
                case 'write':
                case 'compare': {
                    const node = layout.nodes.find((n) => n.first.g === g && n.first.move === m);
                    if (node) nodeAt(node.id).entering = active;
                    break;
                }
                case 'picture': {
                    const node = layout.nodes.find((n) => n.first.g === g && n.first.move === m);
                    if (!node) break;
                    if (landed) nodeAt(node.id).entering = false;
                    else scene.pictureOpen = node.id;
                    if (landed) nodeAt(node.id);
                    break;
                }
                case 'search': {
                    const strip = layout.nodes.find((n) => n.first.g === g && n.first.move === m);
                    if (!strip || strip.kind !== 'strip') break;
                    nodeAt(strip.id).entering = active;
                    const n = strip.chips.length;
                    const span = Math.max(1, flat.words.length - t.start);
                    const progress = active ? Math.min(1, (position.shown - t.start) / span) : 1;
                    const finished = !active || (position.shown >= flat.words.length - 1 && position.shown >= t.start + 1) || progress >= 1;
                    const foundIndex = strip.found ? strip.chips.findIndex((c) => c.id === strip.found) : -1;
                    scene.strips[strip.id] = { scan: finished ? (foundIndex >= 0 ? foundIndex : n - 1) : Math.min(n - 1, Math.floor(progress * n)), done: finished };
                    break;
                }
                case 'connect': {
                    const edge = layout.edges.find((e) => e.first.g === g && e.first.move === m);
                    if (edge) {
                        edgeView.set(edge.id, { id: edge.id, entering: active, dim: false });
                        sentenceEdges.push(edge.id);
                    }
                    break;
                }
                case 'send': {
                    const edge = layout.edges.find((e) => e.first.g === g && e.first.move === m);
                    if (edge && active) {
                        scene.sends.push(edge.id);
                        sentenceEdges.push(edge.id);
                    }
                    break;
                }
                case 'keep':
                    for (const ref of move.go) {
                        const id = find(layout, ref);
                        if (!id) continue;
                        if (nodeIds.has(id)) {
                            const v = shownNodes.get(id);
                            if (v) v.faded = true;
                        }
                        else scene.faded.push(id);
                    }
                    for (const ref of move.stay) {
                        const id = find(layout, ref);
                        if (!id) continue;
                        if (nodeIds.has(id)) {
                            const v = shownNodes.get(id);
                            if (v) v.kept = true;
                        }
                        else scene.kept.push(id);
                    }
                    break;
                case 'mark': {
                    const id = find(layout, move.id);
                    if (id) scene.marks.push({ target: id, words: move.words, entering: active });
                    break;
                }
            }
        });
        if (g >= stepFirst) {
            // oldest first, by the last time each thing was touched: what the step came back to last is the newest
            for (const id of sentenceFocus) {
                const rect = layout.targets[id].rect;
                const old = recentRects.indexOf(rect);
                if (old >= 0) recentRects.splice(old, 1);
                recentRects.push(rect);
            }
            for (const e of layout.edges) if (e.first.g === g && e.path.length) recentArrows.push(arrowBox(e));
        }
        if (g === current) {
            focus = sentenceFocus.length ? sentenceFocus : lastFocus;
            focusEdges.push(...(sentenceFocus.length ? sentenceEdges : []));
        } else if (sentenceFocus.length) lastFocus = sentenceFocus;
    }

    // a thing that has not appeared yet is not drawn, even if the camera is on its way to where it will be
    const visible = new Set(Array.from(shownNodes.keys()));
    shownNodes.forEach((v, id) => {
        scene.nodes[id] = v;
    });
    scene.edges = Array.from(edgeView.values());
    const unique = (ids: string[]): string[] => Array.from(new Set(ids));
    scene.focus = position.calm ? [] : unique(focus);
    for (const id of scene.focus) if (visible.has(id)) scene.nodes[id].dim = false;
    if (!position.calm) {
        visible.forEach((id) => {
            if (!scene.focus.includes(id)) scene.nodes[id].dim = true;
        });
        scene.edges = scene.edges.map((e) => ({ ...e, dim: !focusEdges.includes(e.id) && !(layoutEdgeIn(layout, e.id, scene.focus)) }));
    }
    scene.focusRects = scene.focus.map((id) => layout.targets[id].rect);
    if (!position.calm) {
        for (const id of focusEdges) {
            const edge = layout.edges.find((e) => e.id === id);
            if (edge && edge.path.length) scene.focusArrows.push(arrowBox(edge));
        }
    }
    scene.recent = recentRects;
    scene.recentArrows = recentArrows;
    const { at, source } = timeline.sentences[current].sentence;
    scene.litAt = source === 'lesson' ? at : '';
    return scene;
};

/** An arrow with its label. */
export const arrowBox = (edge: { path: { x: number; y: number }[]; labelRect?: Rect }): Rect => {
    const box = pathBox(edge.path);
    return edge.labelRect ? union([box, edge.labelRect]) : box;
};

const pathBox = (path: { x: number; y: number }[]): Rect => {
    const xs = path.map((p) => p.x);
    const ys = path.map((p) => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

/** An arrow is not dimmed when both the things it joins are in focus. */
const layoutEdgeIn = (layout: SceneLayout, id: string, focus: string[]): boolean => {
    const edge = layout.edges.find((e) => e.id === id);
    return !!edge && focus.includes(layout.targets[edge.from].node) && focus.includes(layout.targets[edge.to].node);
};

/** The rectangle that holds everything shown: for the camera when the tutor is calm. */
export const shownRect = (layout: SceneLayout, scene: SceneState): Rect | undefined => {
    const rects = Object.keys(scene.nodes).map((id) => layout.targets[id].rect);
    for (const e of scene.edges) {
        const edge = layout.edges.find((x) => x.id === e.id);
        if (edge) rects.push(pathBox(edge.path));
        if (edge?.labelRect) rects.push(edge.labelRect);
    }
    return rects.length ? union(rects) : undefined;
};
