import { bottom, centre, inflate, overlaps, right, segmentCrosses, union, type Point, type Rect } from './geometry';
import { FONT, LINE, textBlock, textWidth } from './text';
import type { Licence, Move, PictureImage, Session } from './types';

/**
 * Automatic layout of a whole session: where every thing, arrow and label goes, from the moves alone. The AI never
 * gives positions. The layout does not depend on the position of the playback, so nothing moves when something new
 * appears, and a thing is where the learner saw it before. Things go in rows in the order they are first named; a
 * thing is as high as it needs to be, and rows are centred, so that things named one after the other sit side by
 * side and the arrows between them are straight.
 *
 * What the layout promises (and `layout.test.ts` checks, for the sample and for generated sessions): no two things
 * overlap, no arrow crosses a thing it does not join, no label overlaps a thing or another label.
 */

export interface Trigger {
    /** The sentence (`g`, as in `engine.ts`) whose move creates it, and the number of that move. */
    g: number;
    move: number;
}

export interface Chip {
    id: string;
    label: string;
    rect: Rect;
    /** The glyph number, from the list of glyphs. */
    glyph: number;
    /** The width and height of the round glyph. */
    d: number;
}

export interface CompareCard {
    id: string;
    name: string;
    shows: string;
    lines: string[];
    nameLines: string[];
    rect: Rect;
}

interface NodeBase {
    id: string;
    rect: Rect;
    /** What a person who cannot see the board is told. */
    label: string;
    first: Trigger;
}

export interface CardNode extends NodeBase {
    kind: 'card' | 'panel';
    shape: string;
    icon: string;
    lines: string[];
}

export interface PictureNode extends NodeBase {
    kind: 'picture';
    of: string;
    shows: string;
    image?: PictureImage;
    titleLines: string[];
    creditLines: string[];
    /** The picture or the drawing, inside the node. */
    tile: Rect;
}

export interface StripNode extends NodeBase {
    kind: 'strip';
    chips: Chip[];
    /** The chip that fits, if one does. */
    found?: string;
    /** The box this search is drawn inside, when it has `inside`: the strip then has no frame of its own and takes no place in a row. */
    host?: string;
}

export interface WriteNode extends NodeBase {
    kind: 'write';
    text: string;
    as: 'words' | 'numbers' | 'formula';
    lines: string[];
    size: number;
    lineHeight: number;
}

export interface CompareNode extends NodeBase {
    kind: 'compare';
    on: string;
    onLines: string[];
    cards: [CompareCard, CompareCard];
}

export type SceneNode = CardNode | PictureNode | StripNode | WriteNode | CompareNode;

export interface SceneEdge {
    id: string;
    kind: 'connect' | 'send';
    /** What an arrow joins: ids of things, chips or sides of a comparison. */
    from: string;
    to: string;
    /** The label of an arrow, or what a sent thing is. */
    label: string;
    /** From the first end to the second; the head is at the last point. */
    path: Point[];
    labelRect?: Rect;
    first: Trigger;
}

/** What a name can point at: a thing, a chip of a search, a side of a comparison. */
export interface Target {
    id: string;
    /** The thing it is part of (its own id for a thing). */
    node: string;
    rect: Rect;
    label: string;
    /** The text it holds, for a highlighter. */
    text: string;
}

export interface SceneLayout {
    nodes: SceneNode[];
    edges: SceneEdge[];
    targets: Record<string, Target>;
    /** Lower-case names and ids, and what each points at. */
    refs: Record<string, string>;
    bounds: Rect;
    /** What is wrong with the session: names that point at nothing, things used before they are placed. Empty for a good one. */
    issues: string[];
}

/** How close things stand, and whether cards give up room: the step layout is `STEP_ARRANGEMENT`; the final picture tries others. */
export interface Arrangement {
    /** The least gap between two things in a row. */
    h: number;
    /** The gap between rows. */
    v: number;
    /** Room beyond the label of an arrow between neighbours. */
    label: number;
    /** Pictures put their credit beside the title on wider, shorter cards; comparisons stand closer. */
    compact: boolean;
}

export const STEP_ARRANGEMENT: Arrangement = { h: 88, v: 56, label: 44, compact: false };

export interface LayoutOptions {
    /** How things are spaced; the step layout when not given. */
    arrangement?: Arrangement;
    /** Stop after the things have their places: no arrows, no labels (for trying many widths cheaply). */
    rectsOnly?: boolean;
    /** The widest a row may be, in board units. */
    rowWidth?: number;
    /** How the licences are named in the language shown (for the room a picture's credit needs). */
    licenceNames?: Record<Licence, string>;
    /**
     * Route more carefully: around the labels already placed as well as the things (two arrows between the same two things
     * must not run through each other's label), and not within a few units of the head of another arrow. The fixed sample is laid
     * out without, so that its arrows stay as they were drawn; sessions the AI writes are laid out with.
     */
    careful?: boolean;
}

export const ROW_WIDTH = 980;
const PAD = 14;
const EDGE_GAP = 5;
const LABEL_H = 28;

export const GLYPHS = 6;

export const normalise = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');
export const slug = (name: string): string => `pic:${normalise(name).replace(/[^a-z0-9\u00c0-\u024f\u1e00-\u1eff]+/g, '-')}`;

const CARD_TEXT_W = 190;
const PANEL = { minW: 150 };
const PICTURE = { tile: 96, text: 168 };
const PICTURE_COMPACT = { tile: 84, text: 260 };
const CHIP_NORMAL = { d: 52, minW: 64, row: 6, gap: 6 };
const CHIP_COMPACT = { d: 44, minW: 56, row: 6, gap: 4 };
const WRITE_MAX = 520;
const CARD_W_NORMAL = 236;
const CARD_W_COMPACT = 204;
const CARD_GAP = 28;
const CARD_GAP_COMPACT = 14;

/** The width of the label of an arrow, as a pill. */
export const labelSize = (label: string): { w: number; h: number } => ({ w: textWidth(label, FONT.body) + 24, h: LABEL_H });

export const cardNode = (id: string, move: Extract<Move, { type: 'place' }>, first: Trigger): CardNode => {
    const panel = move.shape === 'box';
    if (panel) {
        const block = textBlock(move.name, 250, FONT.name, LINE.name, true);
        // a box is as big as its name needs; one with a search inside is made bigger below, before the rows are laid out
        return { kind: 'panel', id, first, label: move.name, shape: 'box', icon: '', lines: block.lines, rect: { x: 0, y: 0, w: Math.max(PANEL.minW, block.w + 2 * PAD + 8), h: block.h + 2 * PAD + 6 } };
    }
    const block = textBlock(move.name, CARD_TEXT_W, FONT.name, LINE.name, true);
    const glyph = 36;
    return {
        kind: 'card',
        id,
        first,
        label: move.name,
        shape: move.shape,
        icon: move.icon ?? '',
        lines: block.lines,
        rect: { x: 0, y: 0, w: Math.max(150, PAD + glyph + 12 + block.w + PAD + 4), h: Math.max(64, block.h + 2 * PAD + 6) },
    };
};

export const pictureNode = (id: string, move: Extract<Move, { type: 'picture' }>, first: Trigger, creditText: string, compact = false): PictureNode => {
    const PIC = compact ? PICTURE_COMPACT : PICTURE;
    const title = textBlock(move.of, PIC.text, FONT.name, LINE.name, true);
    const credit = creditText ? textBlock(creditText, PIC.text, FONT.body, LINE.body) : { lines: [], w: 0, h: 0 };
    const textH = title.h + (credit.h ? 6 + credit.h : 0);
    const inner = Math.max(PIC.tile, textH);
    const w = PAD + PIC.tile + 14 + Math.max(title.w, credit.w) + PAD;
    return {
        kind: 'picture',
        id,
        first,
        label: move.of,
        of: move.of,
        shows: move.shows,
        image: move.image,
        titleLines: title.lines,
        creditLines: credit.lines,
        tile: { x: PAD, y: PAD + (inner - PIC.tile) / 2, w: PIC.tile, h: PIC.tile },
        rect: { x: 0, y: 0, w, h: inner + 2 * PAD },
    };
};

export const stripNode = (id: string, move: Extract<Move, { type: 'search' }>, first: Trigger, compact = false): StripNode => {
    const CHIP = compact ? CHIP_COMPACT : CHIP_NORMAL;
    // the things looked through are drawn as shapes without words; only the one that fits is named, under its shape
    const foundIndex = move.found ? move.through.findIndex((label) => normalise(label) === normalise(move.found)) : -1;
    const rows: Chip[][] = [];
    move.through.forEach((label, i) => {
        if (i % CHIP.row === 0) rows.push([]);
        const named = i === foundIndex;
        rows[rows.length - 1].push({ id: `${id}#${i}`, label, glyph: i % GLYPHS, d: CHIP.d, rect: { x: 0, y: 0, w: named ? Math.max(CHIP.minW, textWidth(label, FONT.body) + 12) : CHIP.d + 8, h: 0 } });
    });
    const rowH = CHIP.d + 6 + LINE.body;
    let width = 0;
    rows.forEach((row, r) => {
        let x = PAD;
        for (const chip of row) {
            chip.rect = { x, y: PAD + r * (rowH + CHIP.gap), w: chip.rect.w, h: rowH };
            x += chip.rect.w + CHIP.gap;
        }
        width = Math.max(width, x - CHIP.gap + PAD);
    });
    const chips = rows.flat();
    const found = foundIndex >= 0 ? chips[foundIndex].id : undefined;
    return { kind: 'strip', id, first, label: move.through.join(', '), chips, found, rect: { x: 0, y: 0, w: width, h: rows.length * rowH + (rows.length - 1) * CHIP.gap + 2 * PAD } };
};

export const writeNode = (id: string, move: Extract<Move, { type: 'write' }>, first: Trigger): WriteNode => {
    const big = move.as !== 'words';
    const size = big ? FONT.big : 22;
    const lineHeight = big ? LINE.big : 30;
    const block = textBlock(move.text, WRITE_MAX, size, lineHeight, !big);
    return { kind: 'write', id, first, label: move.text, text: move.text, as: move.as, lines: block.lines, size, lineHeight, rect: { x: 0, y: 0, w: block.w + 28, h: block.h + 20 } };
};

export const compareNode = (id: string, move: Extract<Move, { type: 'compare' }>, first: Trigger, compact = false): CompareNode => {
    const CARD_W = compact ? CARD_W_COMPACT : CARD_W_NORMAL;
    const gap = compact ? CARD_GAP_COMPACT : CARD_GAP;
    const inner = CARD_W - 2 * PAD;
    const side = (key: 'a' | 'b'): CompareCard => {
        const name = textBlock(move[key], inner, FONT.name, LINE.name, true);
        const shows = textBlock(key === 'a' ? move.aShows : move.bShows, inner, FONT.body, LINE.body);
        return { id: `${id}:${key}`, name: move[key], shows: key === 'a' ? move.aShows : move.bShows, nameLines: name.lines, lines: shows.lines, rect: { x: 0, y: 0, w: CARD_W, h: name.h + 6 + shows.h + 2 * PAD } };
    };
    const a = side('a');
    const b = side('b');
    const cardH = Math.max(a.rect.h, b.rect.h);
    const width = 2 * CARD_W + gap + 2 * PAD;
    const onBlock = textBlock(move.on, width - 2 * PAD, FONT.body, LINE.body);
    const top = PAD + onBlock.h + (compact ? 8 : 12);
    a.rect = { x: PAD, y: top, w: CARD_W, h: cardH };
    b.rect = { x: PAD + CARD_W + gap, y: top, w: CARD_W, h: cardH };
    return { kind: 'compare', id, first, label: move.on, on: move.on, onLines: onBlock.lines, cards: [a, b], rect: { x: 0, y: 0, w: width, h: top + cardH + PAD } };
};

/** How a licence is named, in English; the player passes the names of the language it shows. */
// eslint-disable-next-line @typescript-eslint/naming-convention -- the keys are the licence ids of the session format
export const LICENCE_NAMES: Record<Licence, string> = { 'public-domain': 'Public domain', cc0: 'CC0', 'cc-by': 'CC BY', 'cc-by-sa': 'CC BY-SA' };

/** The credit line of a picture: who made it and under what licence. The player writes the same line, so the layout gives it room. */
export const creditLine = (image: PictureImage, names: Record<Licence, string>): string => `${image.maker}. ${names[image.licence] ?? image.licence}`;

interface RawEdge {
    id: string;
    kind: 'connect' | 'send';
    from: string;
    to: string;
    label: string;
    first: Trigger;
}

export const layoutSession = (session: Session, options: LayoutOptions = {}): SceneLayout => {
    const rowWidth = options.rowWidth ?? ROW_WIDTH;
    const licenceNames = options.licenceNames ?? LICENCE_NAMES;
    const arrangement = options.arrangement ?? STEP_ARRANGEMENT;
    const { h: H_GAP, v: V_GAP, label: LABEL_MARGIN } = arrangement;
    const issues: string[] = [];
    const nodes: SceneNode[] = [];
    const refs: Record<string, string> = {};
    const nodeOf: Record<string, string> = {};
    const rawEdges: RawEdge[] = [];
    const draftTargets: Record<string, { node: string; label: string; text: string }> = {};

    const known = (id: string, node: string, label: string, text = ''): void => {
        draftTargets[id] = { node, label, text };
        nodeOf[id] = node;
    };
    // a thing's own id and name are `primary`; the names of what is drawn inside or about a thing (a chip, a side of a comparison,
    // the subject of a picture) are not: when one is already a thing's name it points there, and that is no fault
    const name = (key: string, id: string, at: string, secondary = false): void => {
        const k = normalise(key);
        if (!k) return;
        if (refs[k] && refs[k] !== id) {
            if (secondary) return;
            issues.push(`${at}: the name “${key}” is used for two things`);
        }
        refs[k] = id;
    };
    const add = (node: SceneNode, names: string[], at: string, text = '', secondary: string[] = []): void => {
        if (nodeOf[node.id]) issues.push(`${at}: the id “${node.id}” is used twice`);
        nodes.push(node);
        known(node.id, node.id, node.label, text);
        names.forEach((n) => name(n, node.id, at));
        secondary.forEach((n) => name(n, node.id, at, true));
    };

    let g = 0;
    // pass 1: the things, in the order they are named
    for (const step of session.steps) {
        for (const sentence of step.sentences) {
            sentence.moves.forEach((move, m) => {
                const first: Trigger = { g, move: m };
                const at = `sentence ${g + 1}, move ${m + 1} (${move.type})`;
                switch (move.type) {
                    case 'place':
                        add(cardNode(move.id, move, first), [move.id, move.name], at);
                        break;
                    case 'picture': {
                        const id = slug(move.of);
                        add(pictureNode(id, move, first, move.image ? creditLine(move.image, licenceNames) : '', arrangement.compact), [id], at, '', [move.of]);
                        break;
                    }
                    case 'search': {
                        const id = `search:${g}.${m}`;
                        const strip = stripNode(id, move, first, arrangement.compact);
                        if (move.inside) {
                            const hostId = refs[normalise(move.inside)];
                            const host = nodes.find((n) => n.id === hostId);
                            if (!host || host.kind !== 'panel') issues.push(`${at}: “${move.inside}” is not a box placed before this search`);
                            else if (nodes.some((n) => n.kind === 'strip' && n.host === host.id)) issues.push(`${at}: “${move.inside}” already has a search inside`);
                            else strip.host = host.id;
                        }
                        add(strip, [id], at);
                        strip.chips.forEach((c) => {
                            known(c.id, id, c.label, c.label);
                            name(c.label, c.id, at, true);
                        });
                        if (move.found && !strip.found) issues.push(`${at}: “${move.found}” is not one of the things looked through`);
                        break;
                    }
                    case 'write':
                        add(writeNode(move.id, move, first), [move.id], at, move.text);
                        break;
                    case 'compare': {
                        const id = `compare:${g}.${m}`;
                        const cmp = compareNode(id, move, first, arrangement.compact);
                        add(cmp, [id], at);
                        cmp.cards.forEach((c) => {
                            known(c.id, id, c.name, c.shows);
                            name(c.name, c.id, at, true);
                        });
                        break;
                    }
                    default:
                        break;
                }
            });
            g += 1;
        }
    }

    // a box with a search inside has room for it from the start: its name above, the things looked through below
    for (const strip of nodes) {
        if (strip.kind !== 'strip' || !strip.host) continue;
        const host = nodes.find((n) => n.id === strip.host) as CardNode;
        // it has no frame of its own inside a box, so it needs none of the room a frame keeps inside
        strip.chips.forEach((c) => (c.rect = { ...c.rect, x: c.rect.x - PAD, y: c.rect.y - PAD }));
        strip.rect = { ...strip.rect, w: strip.rect.w - 2 * PAD, h: strip.rect.h - 2 * PAD };
        host.rect = { ...host.rect, w: Math.max(host.rect.w, strip.rect.w + 2 * PAD), h: PAD + host.lines.length * LINE.name + 10 + strip.rect.h + PAD };
    }
    const hosted = new Set(nodes.filter((n) => n.kind === 'strip' && n.host).map((n) => n.id));
    const hostOf = (id: string): string => (nodes.find((n) => n.id === id && n.kind === 'strip') as StripNode | undefined)?.host ?? id;

    // pass 2: the arrows, and every name a move uses must point at something placed before
    const where = new Map<string, Trigger>();
    nodes.forEach((n) => {
        where.set(n.id, n.first);
        if (n.kind === 'strip') n.chips.forEach((c) => where.set(c.id, n.first));
        if (n.kind === 'compare') n.cards.forEach((c) => where.set(c.id, n.first));
    });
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
    g = 0;
    for (const step of session.steps) {
        for (const sentence of step.sentences) {
            sentence.moves.forEach((move, m) => {
                const at: Trigger = { g, move: m };
                if (move.type === 'connect' || move.type === 'send') {
                    const from = use(move.from, at, move.type);
                    const to = use(move.to, at, move.type);
                    if (from && to) {
                        if (nodeOf[from] === nodeOf[to]) issues.push(`sentence ${g + 1}, move ${m + 1} (${move.type}): both ends are the same thing`);
                        else rawEdges.push({ id: `e${g}.${m}`, kind: move.type, from, to, label: move.type === 'connect' ? move.label : move.what, first: at });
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
    }

    // rows: things in the order they are named; the gap after a thing leaves room for the labels of the arrows to the next
    const labelBetween = (a: string, b: string): number =>
        rawEdges
            .filter((e) => e.kind === 'connect' && e.label && ((nodeOf[e.from] === a && nodeOf[e.to] === b) || (nodeOf[e.from] === b && nodeOf[e.to] === a)))
            .reduce((w, e) => Math.max(w, labelSize(e.label).w), 0);
    const rows: SceneNode[][] = [];
    let used = 0;
    for (const node of nodes.filter((n) => !hosted.has(n.id))) {
        const row = rows[rows.length - 1];
        const gap = row ? Math.max(H_GAP, labelBetween(row[row.length - 1].id, node.id) + LABEL_MARGIN) : 0;
        if (row && used + gap + node.rect.w <= rowWidth) {
            used += gap + node.rect.w;
            row.push(node);
        } else {
            rows.push([node]);
            used = node.rect.w;
        }
    }
    const rowRects: Rect[] = [];
    let y = 0;
    for (const row of rows) {
        const h = Math.max(...row.map((n) => n.rect.h));
        let x = 0;
        row.forEach((node, i) => {
            if (i > 0) x += Math.max(H_GAP, labelBetween(row[i - 1].id, node.id) + LABEL_MARGIN);
            node.rect = { x, y: y + (h - node.rect.h) / 2, w: node.rect.w, h: node.rect.h };
            x += node.rect.w;
        });
        rowRects.push({ x: 0, y, w: x, h });
        y += h + V_GAP;
    }
    // the row of things is centred on the widest row, so a short row does not hug the left edge
    const widest = Math.max(0, ...rowRects.map((r) => r.w));
    rows.forEach((row, i) => {
        const shift = Math.round((widest - rowRects[i].w) / 2);
        row.forEach((node) => (node.rect = { ...node.rect, x: node.rect.x + shift }));
        rowRects[i] = { ...rowRects[i], x: shift };
    });

    // the things looked through, inside the box that holds them
    for (const strip of nodes) {
        if (strip.kind !== 'strip' || !strip.host) continue;
        const host = nodes.find((n) => n.id === strip.host) as CardNode;
        const header = PAD + host.lines.length * LINE.name + 10;
        strip.rect = { x: Math.round(host.rect.x + (host.rect.w - strip.rect.w) / 2), y: host.rect.y + header, w: strip.rect.w, h: strip.rect.h };
    }

    // targets: absolute rectangles of things, chips and sides of comparisons
    const targets: Record<string, Target> = {};
    for (const node of nodes) {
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
    }

    if (options.rectsOnly) return { nodes, edges: [], targets, refs, bounds: union(nodes.map((n) => n.rect)), issues };

    const obstacles = nodes.filter((n) => !hosted.has(n.id)).map((n) => ({ id: n.id, rect: n.rect }));
    const bounds0 = union(nodes.filter((n) => !hosted.has(n.id)).map((n) => n.rect));
    const gutterYs = [bounds0.y - V_GAP / 2, ...rowRects.map((r) => r.y + r.h + V_GAP / 2)];
    const gutterXs = [bounds0.x - 40, right(bounds0) + 40];
    rows.forEach((row) => {
        for (let i = 1; i < row.length; i++) gutterXs.push((right(row[i - 1].rect) + row[i].rect.x) / 2);
    });

    const edges: SceneEdge[] = [];
    const labels: Rect[] = [];
    for (const e of rawEdges) {
        const a = targets[e.from];
        const b = targets[e.to];
        const [fromNode, toNode] = [hostOf(a.node), hostOf(b.node)];
        // the labels already placed are in the way too: an arrow does not run through the label of another
        const others = obstacles.filter((o) => o.id !== fromNode && o.id !== toNode).map((o) => o.rect);
        if (options.careful) others.push(...labels);
        const path = route(targets[fromNode].rect, targets[toNode].rect, others, gutterXs, gutterYs, issues, e.id, edges.map((x) => x.path), options.careful);
        let labelRect: Rect | undefined;
        if (e.kind === 'connect' && e.label) {
            const size = labelSize(e.label);
            labelRect = placeLabel(path, size, obstacles.map((o) => o.rect), labels, edges.map((x) => x.path));
            if (!labelRect) issues.push(`${e.id}: no room for the label “${e.label}”`);
            else labels.push(labelRect);
        }
        edges.push({ id: e.id, kind: e.kind, from: e.from, to: e.to, label: e.label, path, labelRect, first: e.first });
    }

    const everything = [...nodes.map((n) => n.rect), ...edges.flatMap((e) => (e.path.length ? [pathRect(e.path)] : [])), ...labels];
    return { nodes, edges, targets, refs, bounds: union(everything), issues };
};

export const pathRect = (path: Point[]): Rect => {
    const xs = path.map((p) => p.x);
    const ys = path.map((p) => p.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
};

type Dir = 0 | 1 | 2 | 3; // east, south, west, north
const STEP: Point[] = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
];
const BEND = 220;
const LANE = 22;

interface Port {
    at: Point;
    /** The direction out of the thing. */
    out: Dir;
    /** What it costs to use this port: the middle of a side is free, the sides of it are not, so they are used when the middle is taken. */
    cost: number;
}

/** Where along a side an arrow may meet a thing: the middle first, then a quarter in from either end. */
const SIDE_AT = [
    { f: 0.5, cost: 0 },
    { f: 0.25, cost: 14 },
    { f: 0.75, cost: 14 },
];

const portsOf = (r: Rect): Port[] => {
    const out: Port[] = [];
    for (const { f, cost } of SIDE_AT) {
        out.push({ at: { x: right(r), y: r.y + r.h * f }, out: 0, cost });
        out.push({ at: { x: r.x + r.w * f, y: bottom(r) }, out: 1, cost });
        out.push({ at: { x: r.x, y: r.y + r.h * f }, out: 2, cost });
        out.push({ at: { x: r.x + r.w * f, y: r.y }, out: 3, cost });
    }
    return out;
};

/** Two parallel stretches of different arrows closer than this are one stretch to the eye. */
export const ARROW_SEP = 14;
/** No stretch of another arrow passes closer than this to the end of an arrow. */
const ARROW_END_CLEAR = 6;
/** Crossing another arrow at a right angle is allowed, but only when the other ways cost more than this. */
const CROSS_COST = 700;

interface Seg {
    a: Point;
    b: Point;
}

const segmentsOf = (paths: Point[][]): { segs: Seg[]; ends: Point[] } => {
    const segs: Seg[] = [];
    const ends: Point[] = [];
    for (const path of paths) {
        if (path.length < 2) continue;
        ends.push(path[0], path[path.length - 1]);
        for (let i = 1; i < path.length; i++) if (path[i].x === path[i - 1].x || path[i].y === path[i - 1].y) segs.push({ a: path[i - 1], b: path[i] });
    }
    return { segs, ends };
};

const overlapLen = (a1: number, a2: number, b1: number, b2: number): number => Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2));

/** What a stretch from p to q does to the arrows already drawn: nothing, crosses one at a right angle, or runs along one or meets its end (not allowed). */
const meets = (p: Point, q: Point, taken: { segs: Seg[]; ends: Point[] }, careful = false): 'free' | 'cross' | 'share' => {
    const horizontal = p.y === q.y;
    // a stretch that passes close to the end of an arrow, in front of its head or beside it, is as bad as one that meets it
    for (const e of careful ? taken.ends : []) {
        const dx = Math.max(Math.min(p.x, q.x) - e.x, 0, e.x - Math.max(p.x, q.x));
        const dy = Math.max(Math.min(p.y, q.y) - e.y, 0, e.y - Math.max(p.y, q.y));
        if (Math.hypot(dx, dy) < ARROW_END_CLEAR) return 'share';
    }
    let crossed = false;
    for (const s of taken.segs) {
        const sHorizontal = s.a.y === s.b.y;
        if (horizontal === sHorizontal) {
            const gap = horizontal ? Math.abs(p.y - s.a.y) : Math.abs(p.x - s.a.x);
            const along = horizontal ? overlapLen(p.x, q.x, s.a.x, s.b.x) : overlapLen(p.y, q.y, s.a.y, s.b.y);
            if (gap < ARROW_SEP && along > -ARROW_SEP) return 'share';
        } else {
            const h = horizontal ? { a: p, b: q } : s;
            const v = horizontal ? s : { a: p, b: q };
            const x = v.a.x;
            const y = h.a.y;
            if (x >= Math.min(h.a.x, h.b.x) && x <= Math.max(h.a.x, h.b.x) && y >= Math.min(v.a.y, v.b.y) && y <= Math.max(v.a.y, v.b.y)) {
                if (taken.ends.some((e) => Math.hypot(e.x - x, e.y - y) < ARROW_SEP + 4)) return 'share';
                crossed = true;
            }
        }
    }
    return crossed ? 'cross' : 'free';
};

/** How many times arrows cross each other at a right angle in a layout (the layout avoids it when it can). */
export const arrowCrossings = (layout: SceneLayout): number => {
    let count = 0;
    const paths = layout.edges.map((e) => e.path);
    for (let i = 0; i < paths.length; i++) {
        const { segs } = segmentsOf([paths[i]]);
        for (let j = i + 1; j < paths.length; j++) {
            for (const s of segmentsOf([paths[j]]).segs) for (const t of segs) if ((s.a.y === s.b.y) !== (t.a.y === t.b.y) && meets(s.a, s.b, { segs: [t], ends: [] }) === 'cross') count++;
        }
    }
    return count;
};

/** Whether a point lies on a stretch of an arrow already drawn. */
const onArrow = (pt: Point, taken: { segs: Seg[] }): boolean =>
    taken.segs.some((s) => pt.x >= Math.min(s.a.x, s.b.x) - ARROW_SEP / 2 && pt.x <= Math.max(s.a.x, s.b.x) + ARROW_SEP / 2 && pt.y >= Math.min(s.a.y, s.b.y) - ARROW_SEP / 2 && pt.y <= Math.max(s.a.y, s.b.y) + ARROW_SEP / 2);

/** A small binary heap of [cost, state]. */
class Heap {
    private a: [number, number][] = [];
    get size(): number {
        return this.a.length;
    }
    push(item: [number, number]): void {
        const a = this.a;
        a.push(item);
        let i = a.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (a[p][0] <= a[i][0]) break;
            [a[p], a[i]] = [a[i], a[p]];
            i = p;
        }
    }
    pop(): [number, number] {
        const a = this.a;
        const top = a[0];
        const last = a.pop()!;
        if (a.length) {
            a[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1;
                const r = l + 1;
                let m = i;
                if (l < a.length && a[l][0] < a[m][0]) m = l;
                if (r < a.length && a[r][0] < a[m][0]) m = r;
                if (m === i) break;
                [a[m], a[i]] = [a[i], a[m]];
                i = m;
            }
        }
        return top;
    }
}

const uniqueSorted = (values: number[]): number[] => Array.from(new Set(values.map((v) => Math.round(v * 100) / 100))).sort((p, q) => p - q);

/**
 * The way for an arrow from one thing to another: straight lines at right angles that cross no other thing, found by
 * the cheapest walk (few bends first, then short) over the lines along the sides of the things and through the gaps
 * between them. It leaves a thing and enters the next one straight on.
 */
export const route = (a: Rect, b: Rect, others: Rect[], gx: number[], gy: number[], issues: string[], id: string, drawn: Point[][] = [], careful = false): Point[] => {
    const taken = segmentsOf(drawn);
    const solid = others.map((r) => inflate(r, 6));
    const own = [inflate(a, -1), inflate(b, -1)];
    const near = (r: Rect): Rect => inflate(r, LANE);
    const portsA = portsOf(a).filter((p) => !onArrow(p.at, taken));
    const portsB = portsOf(b).filter((p) => !onArrow(p.at, taken));
    const xs = uniqueSorted([...gx, ...[a, b, ...others].flatMap((r) => [r.x - LANE, right(r) + LANE, r.x + r.w / 2]), a.x, right(a), b.x, right(b), ...[...portsA, ...portsB].map((p) => p.at.x), ...taken.segs.flatMap((s) => [s.a.x - ARROW_SEP, s.a.x + ARROW_SEP])]);
    const ys = uniqueSorted([...gy, ...[a, b, ...others].flatMap((r) => [r.y - LANE, bottom(r) + LANE, r.y + r.h / 2]), a.y, bottom(a), b.y, bottom(b), ...[...portsA, ...portsB].map((p) => p.at.y), ...taken.segs.flatMap((s) => [s.a.y - ARROW_SEP, s.a.y + ARROW_SEP])]);
    void near;
    const nx = xs.length;
    const ny = ys.length;
    const xi = new Map(xs.map((v, i) => [v, i]));
    const yi = new Map(ys.map((v, i) => [v, i]));
    const free = (p: Point): boolean => !solid.some((r) => p.x > r.x && p.x < right(r) && p.y > r.y && p.y < bottom(r)) && !own.some((r) => p.x > r.x && p.x < right(r) && p.y > r.y && p.y < bottom(r));
    const clear = (p: Point, q: Point): boolean => !solid.some((r) => segmentCrosses(p, q, r)) && !own.some((r) => segmentCrosses(p, q, r));
    const idx = (i: number, j: number, d: Dir): number => (j * nx + i) * 4 + d;

    const dist = new Map<number, number>();
    const from = new Map<number, number>();
    const heap = new Heap();
    for (const p of portsA) {
        const i = xi.get(Math.round(p.at.x * 100) / 100);
        const j = yi.get(Math.round(p.at.y * 100) / 100);
        if (i === undefined || j === undefined) continue;
        const s = idx(i, j, p.out);
        dist.set(s, p.cost);
        heap.push([p.cost, s]);
    }
    const goals = new Map<number, Port>();
    for (const p of portsB) {
        const i = xi.get(Math.round(p.at.x * 100) / 100);
        const j = yi.get(Math.round(p.at.y * 100) / 100);
        if (i === undefined || j === undefined) continue;
        goals.set(j * nx + i, p);
    }
    let reached = -1;
    let reachedCost = Infinity;
    while (heap.size) {
        const [cost, state] = heap.pop();
        if (cost >= reachedCost) break;
        if (cost > (dist.get(state) ?? Infinity)) continue;
        const d = (state % 4) as Dir;
        const cell = (state - d) / 4;
        const i = cell % nx;
        const j = (cell - i) / nx;
        const goal = goals.get(cell);
        if (goal && d === ((goal.out + 2) % 4)) {
            if (cost + goal.cost < reachedCost) {
                reached = state;
                reachedCost = cost + goal.cost;
            }
            continue;
        }
        const here = { x: xs[i], y: ys[j] };
        for (const nd of [d, (d + 1) % 4, (d + 3) % 4] as Dir[]) {
            const ni = i + STEP[nd].x;
            const nj = j + STEP[nd].y;
            if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
            const there = { x: xs[ni], y: ys[nj] };
            if (!free(there) && !goals.has(nj * nx + ni)) continue;
            if (!clear(here, there)) continue;
            const meeting = meets(here, there, taken, careful);
            if (meeting === 'share') continue;
            const c = cost + Math.hypot(there.x - here.x, there.y - here.y) + (nd === d ? 0 : BEND) + (meeting === 'cross' ? CROSS_COST : 0);
            const ns = idx(ni, nj, nd);
            if (c < (dist.get(ns) ?? Infinity)) {
                dist.set(ns, c);
                from.set(ns, state);
                heap.push([c, ns]);
            }
        }
    }
    if (reached < 0) {
        issues.push(`${id}: no clear way to draw this arrow`);
        const ca = centre(a);
        const cb = centre(b);
        return [ca, cb];
    }
    // the corners of the way, and the head stops short of the thing it enters
    const points: Point[] = [];
    for (let s: number | undefined = reached; s !== undefined; s = from.get(s)) {
        const d = (s % 4) as Dir;
        const cell = (s - d) / 4;
        const i = cell % nx;
        const j = (cell - i) / nx;
        points.push({ x: xs[i], y: ys[j] });
    }
    points.reverse();
    const corners = points.filter((p, k) => k === 0 || k === points.length - 1 || !((points[k - 1].x === p.x && p.x === points[k + 1].x) || (points[k - 1].y === p.y && p.y === points[k + 1].y)));
    const last = corners[corners.length - 1];
    const prev = corners[corners.length - 2];
    const len = Math.hypot(last.x - prev.x, last.y - prev.y) || 1;
    corners[corners.length - 1] = { x: last.x - ((last.x - prev.x) / len) * EDGE_GAP, y: last.y - ((last.y - prev.y) / len) * EDGE_GAP };
    return corners;
};

/** How much of an arrow's last stretch no label may cover: its head and a short piece of line before it, so the direction reads. */
export const ARROW_CLEAR = 34;

/** The last `length` units of a path, as the points of a line that ends where the path ends. */
export const tipOf = (path: readonly Point[], length: number = ARROW_CLEAR): Point[] => {
    const tip: Point[] = [path[path.length - 1]];
    let left = length;
    for (let i = path.length - 1; i > 0 && left > 0; i--) {
        const [a, b] = [path[i - 1], path[i]];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len >= left) {
            tip.unshift({ x: b.x + ((a.x - b.x) * left) / (len || 1), y: b.y + ((a.y - b.y) * left) / (len || 1) });
            return tip;
        }
        tip.unshift(a);
        left -= len;
    }
    return tip;
};

/**
 * Puts the label of an arrow on its path where it overlaps nothing, the middle of the longest stretch first, and leaves its
 * head and the line just before it free. When the arrow is too short for that, the label goes beside the line instead.
 */
export const placeLabel = (path: Point[], size: { w: number; h: number }, solids: Rect[], taken: Rect[], lines: Point[][] = []): Rect | undefined => {
    const segments = path
        .slice(1)
        .map((p, i) => ({ a: path[i], b: p, len: Math.hypot(p.x - path[i].x, p.y - path[i].y) }))
        .sort((p, q) => q.len - p.len);
    const tip = tipOf(path);
    const free = (r: Rect, own: boolean): boolean => {
        const fat = inflate(r, 3);
        if (solids.some((o) => overlaps(fat, o)) || taken.some((o) => overlaps(fat, o))) return false;
        if (lines.some((l) => l.slice(1).some((q, k) => segmentCrosses(l[k], q, fat)))) return false;
        // the arrow's own head and the line before it stay visible; beside the line it is the label's own edge that must clear them
        return !tip.slice(1).some((q, k) => segmentCrosses(tip[k], q, own ? fat : r));
    };
    const fractions = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9, 0.03, 0.97];
    for (const f of fractions) {
        for (const s of segments) {
            const cx = s.a.x + (s.b.x - s.a.x) * f;
            const cy = s.a.y + (s.b.y - s.a.y) * f;
            const r: Rect = { x: Math.round(cx - size.w / 2), y: Math.round(cy - size.h / 2), w: size.w, h: size.h };
            if (free(r, true)) return r;
        }
    }
    for (const f of fractions) {
        for (const s of segments) {
            if (s.len < 1) continue;
            const [ux, uy] = [(s.b.x - s.a.x) / s.len, (s.b.y - s.a.y) / s.len];
            const reach = (Math.abs(uy) * size.w + Math.abs(ux) * size.h) / 2 + 8;
            for (const side of [1, -1]) {
                const cx = s.a.x + (s.b.x - s.a.x) * f - uy * reach * side;
                const cy = s.a.y + (s.b.y - s.a.y) * f + ux * reach * side;
                const r: Rect = { x: Math.round(cx - size.w / 2), y: Math.round(cy - size.h / 2), w: size.w, h: size.h };
                if (free(r, false)) return r;
            }
        }
    }
    return undefined;
};

/** Sentences that use a thing, for the layout tests and the screen reader: ids of the things a move points at. */
export const movesTouching = (layout: SceneLayout, move: Move): string[] => {
    const id = (ref: string): string[] => {
        const found = layout.refs[normalise(ref)] ?? (layout.targets[ref] ? ref : undefined);
        return found ? [found] : [];
    };
    switch (move.type) {
        case 'place':
            return id(move.id);
        case 'picture':
            return id(move.of);
        case 'connect':
        case 'send':
            return [...id(move.from), ...id(move.to)];
        case 'search':
            return layout.nodes.filter((n) => n.kind === 'strip' && n.chips.some((c) => normalise(c.label) === normalise(move.through[0] ?? ''))).map((n) => n.id);
        case 'keep':
            return [...move.stay, ...move.go].flatMap(id);
        case 'compare':
            return layout.nodes.filter((n) => n.kind === 'compare' && n.cards[0].name === move.a && n.cards[1].name === move.b).map((n) => n.id);
        case 'write':
            return id(move.id);
        case 'mark':
            return id(move.id);
    }
};
