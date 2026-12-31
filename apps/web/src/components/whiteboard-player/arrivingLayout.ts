import { bottom, inflate, overlaps, right, segmentCrosses, union, type Point, type Rect } from './geometry';
import {
    cardNode,
    compareNode,
    creditLine,
    labelSize,
    LICENCE_NAMES,
    normalise,
    pathRect,
    pictureNode,
    placeLabel,
    ROW_WIDTH,
    route,
    slug,
    STEP_ARRANGEMENT,
    stripNode,
    writeNode,
    type LayoutOptions,
    type SceneEdge,
    type SceneLayout,
    type SceneNode,
    type Target,
    type Trigger,
} from './layout';
import type { Session } from './types';

/**
 * The layout of a session that is still arriving, step by step. `layoutSession` looks at the whole session at once: it
 * centres the rows on the widest one, sizes the gaps for every arrow, and routes every arrow around every thing. Lay
 * out the first steps alone and the later ones after them, and the two boards differ. That is right for a session told
 * from the start; it is wrong for one that is told while it is written, where a step that arrives must not move what the
 * learner has been looking at.
 *
 * Here the steps are laid out one after another, and what a step leaves is never touched again:
 * - things go in rows from the left, in the order they are named, each centred on the line of its row, so the arrows
 *   between neighbours are straight; a row is never centred on the widest row, because the widest row is not known yet;
 * - the gap between neighbours leaves room for the labels of the arrows known when the thing is placed;
 * - an arrow is routed when its step arrives, around the things placed so far and the arrows drawn before it;
 * - a thing that would touch an arrow or a label already drawn goes to a new row below everything instead, so
 *   a later step never has to move an earlier arrow;
 * - a search is drawn in a strip of its own (`inside` is not used: the box would have to grow when the step arrives).
 * Two things differ from `layoutSession`: nothing is centred and a name used twice keeps the first thing it was given.
 * The result of the first n steps is, thing by thing and arrow by arrow, the first part of the result for more steps
 * (`arriving.test.ts`, on every recorded session).
 */

/** How close to an arrow, a label or another thing a new thing may stand. */
const CLEARANCE = 12;
/** The room outside the things and arrows, where an arrow may go round. */
const GUTTER = 40;

/** The widest a row of things may be on a board this wide (in pixels): a little under the board's width, within what the layout is made for. Found by trying the recorded sessions on boards of several sizes. */
export const arrivingRowWidth = (board: { w: number; h: number }): number => {
    if (!(board.w > 0)) return ROW_WIDTH;
    return Math.min(1220, Math.max(520, Math.round((board.w - 80) / 10) * 10));
};

interface Row {
    nodes: SceneNode[];
    /** The line the things of the row are centred on. */
    mid: number;
    /** How far the row has gone to the right. */
    used: number;
}

interface RawEdge {
    id: string;
    kind: 'connect' | 'send';
    from: string;
    to: string;
    label: string;
    first: Trigger;
}

export const layoutArriving = (session: Session, options: LayoutOptions = {}): SceneLayout => {
    const rowWidth = options.rowWidth ?? ROW_WIDTH;
    const licenceNames = options.licenceNames ?? LICENCE_NAMES;
    const arrangement = options.arrangement ?? STEP_ARRANGEMENT;
    const { h: H_GAP, v: V_GAP, label: LABEL_MARGIN } = arrangement;
    const issues: string[] = [];
    const nodes: SceneNode[] = [];
    const refs: Record<string, string> = {};
    const nodeOf: Record<string, string> = {};
    const draftTargets: Record<string, { node: string; label: string; text: string }> = {};
    const targets: Record<string, Target> = {};
    const where = new Map<string, Trigger>();
    const rawEdges: RawEdge[] = [];
    const edges: SceneEdge[] = [];
    const labels: Rect[] = [];
    const rows: Row[] = [];

    const known = (id: string, node: string, label: string, text = ''): void => {
        draftTargets[id] = { node, label, text };
        nodeOf[id] = node;
    };
    // a name used twice keeps the first thing it was given, so what an earlier step pointed at does not change
    const name = (key: string, id: string, at: string, secondary = false): void => {
        const k = normalise(key);
        if (!k) return;
        if (refs[k] && refs[k] !== id) {
            if (!secondary) issues.push(`${at}: the name “${key}” is used for two things`);
            return;
        }
        refs[k] = id;
    };
    const add = (node: SceneNode, names: string[], at: string, text: string, fresh: SceneNode[], secondary: string[] = []): void => {
        if (nodeOf[node.id]) issues.push(`${at}: the id “${node.id}” is used twice`);
        fresh.push(node);
        known(node.id, node.id, node.label, text);
        names.forEach((n) => name(n, node.id, at));
        secondary.forEach((n) => name(n, node.id, at, true));
        where.set(node.id, node.first);
    };
    const use = (ref: string, at: Trigger, what: string): string | undefined => {
        const id = refs[normalise(ref)] ?? (draftTargets[ref] ? ref : undefined);
        const label = `sentence ${at.g + 1}, move ${at.move + 1} (${what})`;
        if (!id) {
            issues.push(`${label}: “${ref}” is not on the board`);
            return undefined;
        }
        const w = where.get(id);
        if (w && (w.g > at.g || (w.g === at.g && w.move > at.move))) issues.push(`${label}: “${ref}” is used before it is placed`);
        return id;
    };

    const labelBetween = (a: string, b: string): number =>
        rawEdges
            .filter((e) => e.kind === 'connect' && e.label && ((nodeOf[e.from] === a && nodeOf[e.to] === b) || (nodeOf[e.from] === b && nodeOf[e.to] === a)))
            .reduce((w, e) => Math.max(w, labelSize(e.label).w), 0);

    const paths = (): Point[][] => edges.map((e) => e.path);
    /** Whether a thing at this place would touch another thing, an arrow or a label already drawn. */
    const blocked = (rect: Rect): boolean => {
        const fat = inflate(rect, CLEARANCE);
        if (nodes.some((n) => n !== undefined && overlaps(fat, n.rect))) return true;
        if (labels.some((l) => overlaps(fat, l))) return true;
        return paths().some((p) => p.some((q, i) => i > 0 && segmentCrosses(p[i - 1], q, fat)));
    };
    /** The lowest point of anything on the board, arrows and labels included. */
    const floor = (): number => Math.max(-V_GAP, ...nodes.map((n) => bottom(n.rect)), ...edges.flatMap((e) => e.path.map((p) => p.y)), ...labels.map(bottom));

    const place = (node: SceneNode): void => {
        const row = rows[rows.length - 1];
        const placedLast = row?.nodes[row.nodes.length - 1];
        const gap = placedLast ? Math.max(H_GAP, labelBetween(placedLast.id, node.id) + LABEL_MARGIN) : 0;
        let x = 0;
        let mid = 0;
        let target: Row | undefined;
        if (row && row.used + gap + node.rect.w <= rowWidth) {
            x = row.used + gap;
            mid = row.mid;
            const candidate = { x, y: mid - node.rect.h / 2, w: node.rect.w, h: node.rect.h };
            if (!blocked(candidate)) target = row;
        }
        if (!target) {
            // a new row below everything, the arrows and labels included
            const top = nodes.length ? floor() + V_GAP : 0;
            x = 0;
            mid = top + node.rect.h / 2;
            target = { nodes: [], mid, used: 0 };
            rows.push(target);
        }
        node.rect = { x, y: Math.round((mid - node.rect.h / 2) * 100) / 100, w: node.rect.w, h: node.rect.h };
        target.nodes.push(node);
        target.used = right(node.rect);
        nodes.push(node);
        // the places of the things inside it, and what a move may point at
        targets[node.id] = { id: node.id, node: node.id, rect: node.rect, label: node.label, text: draftTargets[node.id]?.text ?? '' };
        if (node.kind === 'strip')
            for (const chip of node.chips) {
                chip.rect = { ...chip.rect, x: chip.rect.x + node.rect.x, y: chip.rect.y + node.rect.y };
                targets[chip.id] = { id: chip.id, node: node.id, rect: chip.rect, label: chip.label, text: chip.label };
            }
        if (node.kind === 'compare')
            for (const card of node.cards) {
                card.rect = { ...card.rect, x: card.rect.x + node.rect.x, y: card.rect.y + node.rect.y };
                targets[card.id] = { id: card.id, node: node.id, rect: card.rect, label: card.name, text: card.shows };
            }
    };

    /** The lines an arrow may run along: above the first row, below each row, and beside and between the things. */
    const gutters = (): { xs: number[]; ys: number[] } => {
        const top = Math.min(...nodes.map((n) => n.rect.y));
        const left = Math.min(...nodes.map((n) => n.rect.x));
        const far = Math.max(rowWidth, ...nodes.map((n) => right(n.rect)));
        const ys = [top - V_GAP / 2];
        const xs = [left - GUTTER, far + GUTTER];
        for (const row of rows) {
            ys.push(Math.max(...row.nodes.map((n) => bottom(n.rect))) + V_GAP / 2);
            for (let i = 1; i < row.nodes.length; i++) xs.push((right(row.nodes[i - 1].rect) + row.nodes[i].rect.x) / 2);
        }
        return { xs, ys };
    };

    let g = 0;
    for (const step of session.steps) {
        const fresh: SceneNode[] = [];
        const raw: RawEdge[] = [];
        // the things this step names, in the order they are named
        const stepStart = g;
        for (const sentence of step.sentences) {
            sentence.moves.forEach((move, m) => {
                const first: Trigger = { g, move: m };
                const at = `sentence ${g + 1}, move ${m + 1} (${move.type})`;
                switch (move.type) {
                    case 'place':
                        add(cardNode(move.id, move, first), [move.id, move.name], at, '', fresh);
                        break;
                    case 'picture': {
                        const id = slug(move.of);
                        add(pictureNode(id, move, first, move.image ? creditLine(move.image, licenceNames) : '', arrangement.compact), [id], at, '', fresh, [move.of]);
                        break;
                    }
                    case 'search': {
                        const id = `search:${g}.${m}`;
                        const strip = stripNode(id, move, first, arrangement.compact);
                        add(strip, [id], at, '', fresh);
                        strip.chips.forEach((c) => {
                            known(c.id, id, c.label, c.label);
                            name(c.label, c.id, at, true);
                            where.set(c.id, first);
                        });
                        if (move.found && !strip.found) issues.push(`${at}: “${move.found}” is not one of the things looked through`);
                        break;
                    }
                    case 'write':
                        add(writeNode(move.id, move, first), [move.id], at, move.text, fresh);
                        break;
                    case 'compare': {
                        const id = `compare:${g}.${m}`;
                        const cmp = compareNode(id, move, first, arrangement.compact);
                        add(cmp, [id], at, '', fresh);
                        cmp.cards.forEach((c) => {
                            known(c.id, id, c.name, c.shows);
                            name(c.name, c.id, at, true);
                            where.set(c.id, first);
                        });
                        break;
                    }
                    default:
                        break;
                }
            });
            g += 1;
        }
        // the arrows and what the other moves point at, which must be on the board by then
        g = stepStart;
        for (const sentence of step.sentences) {
            sentence.moves.forEach((move, m) => {
                const at: Trigger = { g, move: m };
                if (move.type === 'connect' || move.type === 'send') {
                    const from = use(move.from, at, move.type);
                    const to = use(move.to, at, move.type);
                    if (from && to) {
                        if (nodeOf[from] === nodeOf[to]) issues.push(`sentence ${g + 1}, move ${m + 1} (${move.type}): both ends are the same thing`);
                        else raw.push({ id: `e${g}.${m}`, kind: move.type, from, to, label: move.type === 'connect' ? move.label : move.what, first: at });
                    }
                } else if (move.type === 'keep') {
                    [...move.stay, ...move.go].forEach((ref) => use(ref, at, 'keep'));
                } else if (move.type === 'mark') {
                    const id = use(move.id, at, 'mark');
                    const text = id ? draftTargets[id]?.text : '';
                    if (id && !normalise(text).includes(normalise(move.words))) issues.push(`sentence ${g + 1}, move ${m + 1} (mark): “${move.words}” is not in “${text}”`);
                }
            });
            g += 1;
        }
        rawEdges.push(...raw);

        for (const node of fresh) place(node);
        if (options.rectsOnly || !nodes.length) continue;

        const { xs, ys } = gutters();
        for (const e of raw) {
            const a = targets[e.from];
            const b = targets[e.to];
            const others = [...nodes.filter((n) => n.id !== a.node && n.id !== b.node).map((n) => n.rect), ...labels];
            // The things next to each other were placed before this arrow was known, so the gap between them may be too small
            // for its label (a second arrow between the same two things, with a label of its own). Then the arrow goes another
            // way, round them, where the label has room.
            const blockers: Rect[] = [];
            const wantsLabel = e.kind === 'connect' && !!e.label;
            let best: { path: Point[]; labelRect?: Rect; problems: string[] } | undefined;
            for (let attempt = 0; attempt < 4; attempt++) {
                const problems: string[] = [];
                const path = route(targets[a.node].rect, targets[b.node].rect, [...others, ...blockers], xs, ys, problems, e.id, paths(), true);
                const labelRect = wantsLabel && !problems.length ? placeLabel(path, labelSize(e.label), nodes.map((n) => n.rect), labels, paths()) : undefined;
                const done = !problems.length && (!wantsLabel || !!labelRect);
                // the first way is kept when no other does better
                if (!best || done) best = { path, labelRect, problems };
                if (done || problems.length) break;
                const longest = path
                    .slice(1)
                    .map((q, i) => pathRect([path[i], q]))
                    .sort((p, q) => q.w + q.h - (p.w + p.h))[0];
                blockers.push(inflate(longest, 10));
            }
            const { path, labelRect, problems } = best!;
            issues.push(...problems);
            if (wantsLabel && !problems.length) {
                if (!labelRect) issues.push(`${e.id}: no room for the label “${e.label}”`);
                else labels.push(labelRect);
            }
            edges.push({ id: e.id, kind: e.kind, from: e.from, to: e.to, label: e.label, path, labelRect, first: e.first });
        }
    }

    const everything = [...nodes.map((n) => n.rect), ...edges.flatMap((e) => (e.path.length ? [pathRect(e.path)] : [])), ...labels];
    return { nodes, edges, targets, refs, bounds: union(everything), issues };
};
