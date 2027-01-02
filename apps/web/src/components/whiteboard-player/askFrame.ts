import { chooseFrame, type Viewport } from './camera';
import { helpSentence, type PlayerState, type Timeline } from './engine';
import { centre, type Rect } from './geometry';
import type { SceneLayout } from './layout';
import { arrowBox, boardAt, type SceneState } from './scene';
import type { Session } from './types';
import { ASK_RANGE, ZOOM_RANGE } from './tutorCamera';

/**
 * What the board shows while the sentence that helps is told (`help`) and while the reason is (`why`): the things that matter, as
 * large as the least zoom of `ASK_RANGE` allows, and the rest dimmed and out of the frame. Pure: rectangles in, rectangles out
 * (docs/whiteboard-step-questions.md, "Larger parts while a question waits", rule 4).
 */

/** A thing on the board: the id of its node (what is dimmed), and the rectangle to frame (a chip or a side for a part of a thing). */
export interface FrameThing {
    id: string;
    rect: Rect;
}

/** An arrow with its label, and the nodes it joins. */
export interface FrameArrow {
    id: string;
    from: string;
    to: string;
    box: Rect;
}

export interface AskShow {
    /** What the camera frames. */
    frame: Rect[];
    /** The nodes that are not dimmed, the first being what matters most. */
    bright: string[];
    /** The arrows that are framed, and so not dimmed. */
    arrows: string[];
}

/** Whether a rectangle goes into the frame with everything that is in it, at the zoom of the range (the least zoom where names are 14 px, or the steps' own). */
const fits = (frame: Rect[], more: Rect, viewport: Viewport, range: { min: number; max: number } = ASK_RANGE): boolean => chooseFrame([...frame, more], viewport, range).length === frame.length + 1;

/**
 * The help: the things the sentence that helps is about, as many as are readable together (the newest, as the tutor frames them
 * while it tells), down to the least zoom where names are 14 px (`ASK_RANGE`), with the arrows of the sentence that fit with them;
 * then the part that was tapped, only if it still fits at the steps' normal least zoom (`ZOOM_RANGE`).
 */
export const helpShow = ({ told, toldArrows, missed }: { told: FrameThing[]; toldArrows: FrameArrow[]; missed: FrameThing | undefined }, viewport: Viewport): AskShow | undefined => {
    if (told.length === 0) return missed ? { frame: [missed.rect], bright: [missed.id], arrows: [] } : undefined;
    const frame = chooseFrame(told.map((t) => t.rect), viewport, ASK_RANGE);
    const bright = told.slice(told.length - frame.length).map((t) => t.id);
    const arrows: string[] = [];
    for (const arrow of toldArrows) {
        if (!bright.includes(arrow.from) || !bright.includes(arrow.to) || !fits(frame, arrow.box, viewport)) continue;
        frame.push(arrow.box);
        arrows.push(arrow.id);
    }
    if (missed && !bright.includes(missed.id) && fits(frame, missed.rect, viewport, ZOOM_RANGE)) {
        frame.push(missed.rect);
        bright.push(missed.id);
    }
    return { frame, bright, arrows };
};

/**
 * The reason: the answer first, then the things its arrows join it to, nearest first, each as long as it (with its arrow, when that
 * fits too) is readable beside what is there, down to the least zoom where names are 14 px (`ASK_RANGE`). The answer alone may be too big to read: the camera then shows it whole.
 */
export const whyShow = ({ answer, joined }: { answer: FrameThing; joined: Array<{ thing: FrameThing; arrow: FrameArrow }> }, viewport: Viewport): AskShow => {
    const frame = [answer.rect];
    const bright = [answer.id];
    const arrows: string[] = [];
    const from = centre(answer.rect);
    const distance = (t: FrameThing) => Math.hypot(centre(t.rect).x - from.x, centre(t.rect).y - from.y);
    for (const { thing, arrow } of [...joined].sort((a, b) => distance(a.thing) - distance(b.thing))) {
        if (bright.includes(thing.id) || !fits(frame, thing.rect, viewport)) continue;
        frame.push(thing.rect);
        bright.push(thing.id);
        if (fits(frame, arrow.box, viewport)) {
            frame.push(arrow.box);
            arrows.push(arrow.id);
        }
    }
    return { frame, bright, arrows };
};

export interface AskShowInput {
    session: Session;
    layout: SceneLayout;
    timeline: Timeline;
    state: PlayerState;
    /** The board at the end of the step, as it is drawn: what is on it now. */
    scene: SceneState;
    viewport: Viewport;
}

/** What to show for the help or the reason of the question in play, or undefined in any other beat. */
export const askShow = ({ session, layout, timeline, state, scene, viewport }: AskShowInput): AskShow | undefined => {
    const here = timeline.sentences[state.g];
    const question = here && timeline.questions[here.step];
    if (!question || (state.beat !== 'help' && state.beat !== 'why')) return undefined;
    const nodeOf = (id: string): string | undefined => layout.targets[id]?.node;
    const arrowOf = (id: string): FrameArrow | undefined => {
        const edge = layout.edges.find((e) => e.id === id);
        const from = edge && nodeOf(edge.from);
        const to = edge && nodeOf(edge.to);
        return edge && edge.path.length && from && to ? { id, from, to, box: arrowBox(edge) } : undefined;
    };
    // only what is on the board at the end of the step, and the arrows that are drawn
    const onBoard = (id: string | undefined): id is string => !!id && !!scene.nodes[id];
    const drawn = (arrow: FrameArrow | undefined): arrow is FrameArrow => !!arrow && scene.edges.some((e) => e.id === arrow.id) && onBoard(arrow.from) && onBoard(arrow.to);

    if (state.beat === 'help') {
        const flat = helpSentence(timeline, state);
        if (!flat) return undefined;
        const told = boardAt(session, layout, { g: flat.g, shown: flat.words.length, calm: false }, timeline);
        const things = told.focus.filter(onBoard).map((id) => ({ id, rect: layout.targets[id].rect }));
        const arrows = layout.edges.filter((e) => e.first.g === flat.g).map((e) => arrowOf(e.id)).filter(drawn);
        const target = state.miss ? layout.targets[state.miss] : undefined;
        const missed = target && onBoard(target.node) ? { id: target.node, rect: target.rect } : undefined;
        return helpShow({ told: things, toldArrows: arrows, missed }, viewport);
    }
    const target = layout.targets[question.answer];
    if (!target || !onBoard(target.node)) return undefined;
    const answer = { id: target.node, rect: target.rect };
    const joined = layout.edges
        .map((e) => arrowOf(e.id))
        .filter(drawn)
        .filter((a) => a.from === answer.id || a.to === answer.id)
        .map((arrow) => {
            const other = arrow.from === answer.id ? arrow.to : arrow.from;
            return { thing: { id: other, rect: layout.targets[other].rect }, arrow };
        });
    return whyShow({ answer, joined }, viewport);
};

/** The scene with everything dimmed but what is shown: a thing that is not bright, and an arrow that is not framed or between two bright things. */
export const dimScene = (scene: SceneState, layout: SceneLayout, show: AskShow): SceneState => {
    const bright = new Set(show.bright);
    // a search inside a box is as bright as its box
    for (const node of layout.nodes) if (node.kind === 'strip' && node.host && bright.has(node.host)) bright.add(node.id);
    const nodes = Object.fromEntries(Object.entries(scene.nodes).map(([id, view]) => [id, { ...view, dim: !bright.has(id) }]));
    const edges = scene.edges.map((view) => {
        const edge = layout.edges.find((e) => e.id === view.id);
        const between = !!edge && bright.has(layout.targets[edge.from]?.node) && bright.has(layout.targets[edge.to]?.node);
        return { ...view, dim: !(show.arrows.includes(view.id) || between) };
    });
    return { ...scene, nodes, edges };
};
