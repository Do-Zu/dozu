'use client';

import { AnimatePresence, motion, type Transition } from 'framer-motion';
import { Check, ImageIcon } from 'lucide-react';
import { memo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Point, Rect } from './geometry';
import { polylineLength } from './geometry';
import { iconFor } from './icons';
import type { CardNode, Chip, CompareNode, PictureNode, SceneEdge, SceneLayout, StripNode, WriteNode } from './layout';
import { segmentLines } from './marks';
import type { MarkView, NodeView, SceneState } from './scene';
import { FONT, LINE } from './text';

/**
 * Draws a layout in the state a position gives it, in board coordinates: things pop in, arrows draw themselves, a
 * sent thing travels along its arrow, a search lights one chip after another, writing appears, a highlighter marks
 * words, and what is not being told is dimmed. It keeps no state of its own: what it draws is the layout, the scene
 * and how to move (`animate`, `reduced`, `speed`). Pointer events never reach it.
 */

export interface SceneViewProps {
    layout: SceneLayout;
    scene: SceneState;
    /** The tutor is telling: things that are new play their entrance. When false (a step jumped to, the whole board) everything is simply there. */
    animate: boolean;
    /** The learner asked for less movement: nothing moves, things are just there. */
    reduced: boolean;
    speed: number;
    /** Which arrangement of the things this is (the steps' or the final picture's). When it changes the things glide to their new places and the arrows draw in again. */
    arrangement?: string;
    /** The picture is not seen while the parts stand as tiles over the board: it stays where it is, so it is back as it was. */
    hidden?: boolean;
}

interface Motion {
    live: boolean;
    reduced: boolean;
    speed: number;
}

const EASE = [0.22, 1, 0.36, 1] as const;
const DIM = 0.4;
const FADED = 0.2;

const tween = (m: Motion, duration: number, delay = 0): Transition => (m.reduced ? { duration: 0 } : { duration: duration / m.speed, delay: delay / m.speed, ease: EASE });
const spring = (m: Motion): Transition => (m.reduced ? { duration: 0 } : { type: 'spring', stiffness: 380 / m.speed, damping: 26, mass: 0.8 });

/** A rectangle the layout gives in board coordinates (a chip, a side of a comparison), as it is inside its thing. */
const within = (rect: Rect, of: Rect): Rect => ({ x: rect.x - of.x, y: rect.y - of.y, w: rect.w, h: rect.h });

const boxStyle = (rect: Rect): CSSProperties => ({ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h });

/** Where a box is, as something to animate to: when the layout changes, the box glides (or, with less movement, is just there). */
const place = (rect: Rect) => ({ left: rect.x, top: rect.y, width: rect.w, height: rect.h });
const glide = (m: Motion): Transition => (m.reduced ? { duration: 0 } : { duration: 0.9, ease: EASE });
const glides = (m: Motion) => ({ left: glide(m), top: glide(m), width: glide(m), height: glide(m) });

/** The glyphs of a search: six shapes that differ at a glance, in the order the sessions list them. */
const Glyph = ({ n, size }: { n: number; size: number }) => {
    const shape = [
        <rect key="square" x="4" y="4" width="16" height="16" rx="2" />,
        <circle key="round" cx="12" cy="12" r="9" />,
        <polygon key="diamond" points="12,2 22,12 12,22 2,12" />,
        <path key="cross" d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" />,
        <polygon key="triangle" points="12,3 22,21 2,21" />,
        <polygon key="hexagon" points="12,2 21,7 21,17 12,22 3,17 3,7" />,
    ][((n % 6) + 6) % 6];
    return (
        <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
            {shape}
        </svg>
    );
};

/** Lines of text, with the words a highlighter marks. A mark grows from the left when it is new. */
const Lines = ({ lines, marks, m, lineHeight, className, reveal }: { lines: readonly string[]; marks: readonly MarkView[]; m: Motion; lineHeight: number; className?: string; reveal?: boolean }) => {
    const segments = segmentLines(lines, marks.map((k) => k.words));
    const fresh = marks.some((k) => k.entering) && m.live;
    return (
        <>
            {segments.map((line, i) => (
                <motion.span
                    key={i}
                    className={`block whitespace-nowrap ${className ?? ''}`}
                    style={{ height: lineHeight, lineHeight: `${lineHeight}px` }}
                    initial={reveal && m.live && !m.reduced ? { clipPath: 'inset(0 100% 0 0)' } : false}
                    animate={{ clipPath: 'inset(0 0% 0 0)' }}
                    transition={tween(m, 0.9, i * 0.75)}
                >
                    {line.map((s, j) =>
                        s.hit ? (
                            <motion.span
                                key={j}
                                className="rounded-sm text-body-foreground"
                                style={{ backgroundImage: 'linear-gradient(hsl(48 96% 53% / 0.55), hsl(48 96% 53% / 0.55))', backgroundRepeat: 'no-repeat', backgroundPosition: '0 70%', boxDecorationBreak: 'clone' }}
                                initial={{ backgroundSize: fresh && !m.reduced ? '0% 70%' : '100% 70%' }}
                                animate={{ backgroundSize: '100% 70%' }}
                                transition={tween(m, 0.7, 0.2)}
                            >
                                {s.text}
                            </motion.span>
                        ) : (
                            <span key={j}>{s.text}</span>
                        ),
                    )}
                </motion.span>
            ))}
        </>
    );
};

const Halo = ({ show, m }: { show: boolean; m: Motion }) => (
    <AnimatePresence>
        {show && (
            <motion.span
                aria-hidden
                className="pointer-events-none absolute -inset-1.5 rounded-2xl ring-2 ring-blue-600 dark:ring-blue-400"
                initial={{ opacity: 0 }}
                animate={{ opacity: m.reduced ? 1 : [0, 1, 0.55] }}
                exit={{ opacity: 0 }}
                transition={m.reduced ? { duration: 0 } : { duration: 1.2 / m.speed }}
            />
        )}
    </AnimatePresence>
);

/** The frame every thing has: where it is, how it comes in and how it looks dimmed, let go or kept. */
const Thing = ({ id, rect, view, m, kept, children }: { id: string; rect: Rect; view: NodeView; m: Motion; kept?: boolean; children: ReactNode }) => (
    <motion.div
        data-node={id}
        style={boxStyle(rect)}
        initial={view.entering && m.live && !m.reduced ? { opacity: 0, scale: 0.78 } : false}
        animate={{ opacity: view.faded ? FADED : view.dim ? DIM : 1, scale: 1, filter: view.faded ? 'grayscale(1)' : 'grayscale(0)', ...place(rect) }}
        transition={{ opacity: tween(m, 0.45), scale: spring(m), filter: tween(m, 0.45), ...glides(m) }}
    >
        <Halo show={view.entering && m.live} m={m} />
        {children}
        {(kept || view.kept) && (
            <span aria-hidden className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-emerald-600 text-white shadow">
                <Check className="size-4" strokeWidth={3} />
            </span>
        )}
    </motion.div>
);

const CardView = ({ node, view, m }: { node: CardNode; view: NodeView; m: Motion }) => {
    const Icon = iconFor(node.shape, node.icon);
    const round = node.shape === 'circle' || node.shape === 'oval';
    return (
        <Thing id={node.id} rect={node.rect} view={view} m={m}>
            <div className={`flex size-full items-center gap-3 border-2 border-border-strong bg-card pl-3.5 pr-[18px] text-body-foreground shadow-sm ${round ? 'rounded-full' : 'rounded-xl'}`}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-info-soft text-info-soft-foreground">
                    <Icon className="size-5" aria-hidden />
                </span>
                <span className="font-semibold" style={{ fontSize: FONT.name }}>
                    {node.lines.map((l, i) => (
                        <span key={i} className="block whitespace-nowrap" style={{ height: LINE.name, lineHeight: `${LINE.name}px` }}>
                            {l}
                        </span>
                    ))}
                </span>
            </div>
        </Thing>
    );
};

const PanelView = ({ node, view, m }: { node: CardNode; view: NodeView; m: Motion }) => (
    <Thing id={node.id} rect={node.rect} view={view} m={m}>
        <div className="flex size-full flex-col rounded-3xl border-2 border-border-strong bg-card p-3.5 text-body-foreground shadow-sm">
            <span className="font-semibold" style={{ fontSize: FONT.name }}>
                {node.lines.map((l, i) => (
                    <span key={i} className="block whitespace-nowrap" style={{ height: LINE.name, lineHeight: `${LINE.name}px` }}>
                        {l}
                    </span>
                ))}
            </span>
        </div>
    </Thing>
);

const PictureView = ({ node, view, m, hold }: { node: PictureNode; view: NodeView; m: Motion; hold: boolean }) => {
    const textTop = (node.rect.h - (node.titleLines.length * LINE.name + (node.creditLines.length ? 6 + node.creditLines.length * LINE.body : 0))) / 2;
    return (
        <Thing id={node.id} rect={node.rect} view={{ ...view, entering: false }} m={{ ...m, live: false }}>
            {/* the picture comes from the big view that shrinks into this place: it shows once that has landed */}
            <motion.div
                className="size-full rounded-xl border-2 border-border-strong bg-card text-body-foreground shadow-sm"
                initial={m.live && !m.reduced && !hold ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={tween(m, 0.3, 0.45)}
            >
                <motion.div className="absolute overflow-hidden rounded-lg border border-border bg-muted" style={boxStyle(node.tile)} animate={place(node.tile)} transition={glides(m)}>
                    {node.image ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a fixed picture of the session, shown at two sizes
                        <img src={node.image.src} alt={node.image.alt} className="size-full object-cover" draggable={false} />
                    ) : (
                        <span className="grid size-full place-items-center text-muted-foreground">
                            <ImageIcon className="size-8" aria-hidden />
                        </span>
                    )}
                </motion.div>
                <motion.div className="absolute" style={{ left: node.tile.x + node.tile.w + 14, top: textTop }} animate={{ left: node.tile.x + node.tile.w + 14, top: textTop }} transition={glides(m)}>
                    <span className="font-semibold" style={{ fontSize: FONT.name }}>
                        {node.titleLines.map((l, i) => (
                            <span key={i} className="block whitespace-nowrap" style={{ height: LINE.name, lineHeight: `${LINE.name}px` }}>
                                {l}
                            </span>
                        ))}
                    </span>
                    {node.creditLines.length > 0 && (
                        <span className="mt-1.5 block text-muted-foreground" style={{ fontSize: FONT.body }}>
                            {node.creditLines.map((l, i) => (
                                <span key={i} className="block whitespace-nowrap" style={{ height: LINE.body, lineHeight: `${LINE.body}px` }}>
                                    {l}
                                </span>
                            ))}
                        </span>
                    )}
                </motion.div>
            </motion.div>
        </Thing>
    );
};

const ChipView = ({ chip, origin, found, scan, done, m, faded }: { chip: Chip; origin: Rect; found: boolean; scan: boolean; done: boolean; m: Motion; faded: boolean }) => {
    const lit = scan && !done;
    const chosen = found && done;
    const passed = done ? !found : false;
    return (
        <motion.div
            style={boxStyle(within(chip.rect, origin))}
            animate={{ opacity: faded ? FADED : passed ? 0.4 : 1, ...place(within(chip.rect, origin)) }}
            transition={{ opacity: tween(m, 0.3), ...glides(m) }}
            className="flex flex-col items-center"
        >
            <motion.span
                className={`grid shrink-0 place-items-center rounded-full border-2 ${chosen ? 'border-[#c2410c] bg-orange-100 text-[#c2410c] dark:bg-orange-950 dark:text-orange-300' : lit ? 'border-blue-600 bg-info-soft text-blue-700 dark:border-blue-400 dark:text-blue-300' : 'border-border-strong bg-background text-muted-foreground'}`}
                style={{ width: chip.d, height: chip.d }}
                animate={{ scale: lit || chosen ? 1.14 : 1 }}
                transition={spring(m)}
            >
                <Glyph n={chip.glyph} size={Math.round(chip.d / 2)} />
            </motion.span>
            {found && (
                // the room is kept from the start; the name shows only once the search has found it
                <span className={`mt-1.5 block whitespace-nowrap font-semibold text-[#c2410c] transition-opacity dark:text-orange-300 ${done ? 'opacity-100' : 'opacity-0'}`} style={{ fontSize: FONT.body, lineHeight: `${LINE.body}px` }}>
                    {chip.label}
                </span>
            )}
        </motion.div>
    );
};

const StripView = ({ node, view, scene, m }: { node: StripNode; view: NodeView; scene: SceneState; m: Motion }) => {
    const looking = scene.strips[node.id] ?? { scan: -1, done: true };
    return (
        <Thing id={node.id} rect={node.rect} view={view} m={m}>
            <div className={node.host ? 'size-full' : 'size-full rounded-xl border-2 border-border-strong bg-card shadow-sm'}>
                {node.chips.map((c) => (
                    <ChipView key={c.id} chip={c} origin={node.rect} found={c.id === node.found} scan={node.chips.indexOf(c) === looking.scan} done={looking.done} m={m} faded={scene.faded.includes(c.id)} />
                ))}
            </div>
        </Thing>
    );
};

const WriteView = ({ node, view, scene, m }: { node: WriteNode; view: NodeView; scene: SceneState; m: Motion }) => {
    const marks = scene.marks.filter((k) => k.target === node.id);
    return (
        <Thing id={node.id} rect={node.rect} view={view} m={m}>
            <div className="flex size-full flex-col justify-center px-3.5 text-body-foreground">
                <span className={node.as === 'words' ? 'font-semibold' : 'font-mono font-semibold tabular-nums'} style={{ fontSize: node.size }}>
                    <Lines lines={node.lines} marks={marks} m={m} lineHeight={node.lineHeight} reveal={view.entering} />
                </span>
            </div>
        </Thing>
    );
};

const CompareView = ({ node, view, scene, m }: { node: CompareNode; view: NodeView; scene: SceneState; m: Motion }) => (
    <Thing id={node.id} rect={node.rect} view={view} m={m}>
        <div className="size-full rounded-xl border-2 border-border-strong bg-muted/50 text-body-foreground shadow-sm">
            <span className="absolute font-medium text-muted-foreground" style={{ left: 14, top: 14, fontSize: FONT.body }}>
                {node.onLines.map((l, i) => (
                    <span key={i} className="block whitespace-nowrap" style={{ height: LINE.body, lineHeight: `${LINE.body}px` }}>
                        {l}
                    </span>
                ))}
            </span>
            {node.cards.map((c, i) => {
                const marks = scene.marks.filter((k) => k.target === c.id);
                const faded = scene.faded.includes(c.id);
                const kept = scene.kept.includes(c.id);
                return (
                    <motion.div
                        key={c.id}
                        style={boxStyle(within(c.rect, node.rect))}
                        className={`rounded-lg border-2 bg-card p-3.5 ${i === 0 ? 'border-blue-600/70 dark:border-blue-400/70' : 'border-[#c2410c]/70'}`}
                        animate={{ opacity: faded ? FADED : 1, ...place(within(c.rect, node.rect)) }}
                        transition={{ opacity: tween(m, 0.4), ...glides(m) }}
                    >
                        <span className="font-semibold" style={{ fontSize: FONT.name }}>
                            {c.nameLines.map((l, k) => (
                                <span key={k} className="block whitespace-nowrap" style={{ height: LINE.name, lineHeight: `${LINE.name}px` }}>
                                    {l}
                                </span>
                            ))}
                        </span>
                        <span className="mt-1.5 block text-muted-foreground" style={{ fontSize: FONT.body }}>
                            <Lines lines={c.lines} marks={marks} m={m} lineHeight={LINE.body} />
                        </span>
                        {kept && (
                            <span aria-hidden className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-emerald-600 text-white shadow">
                                <Check className="size-4" strokeWidth={3} />
                            </span>
                        )}
                    </motion.div>
                );
            })}
        </div>
    </Thing>
);

const pathData = (points: readonly Point[]): string => points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');

/** The path without its last HEAD units, so that the line does not poke through its arrowhead; and the head's three points. */
const HEAD = 11;
const withHead = (path: readonly Point[]): { line: Point[]; head: string } => {
    const n = path.length;
    const tip = path[n - 1];
    const from = path[n - 2];
    const len = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
    const ux = (tip.x - from.x) / len;
    const uy = (tip.y - from.y) / len;
    const base = { x: tip.x - ux * HEAD, y: tip.y - uy * HEAD };
    const line = [...path.slice(0, n - 1), len > HEAD ? base : from];
    const head = `${tip.x},${tip.y} ${base.x - uy * 6},${base.y + ux * 6} ${base.x + uy * 6},${base.y - ux * 6}`;
    return { line, head };
};

const Arrow = ({ edge, entering, dim, m, again }: { edge: SceneEdge; entering: boolean; dim: boolean; m: Motion; again: boolean }) => {
    const { line, head } = withHead(edge.path);
    const draw = entering && m.live && !m.reduced;
    return (
        <motion.g initial={again ? { opacity: 0 } : false} animate={{ opacity: dim ? DIM : 1 }} transition={again ? tween(m, 0.35, 0.8) : tween(m, 0.45)} className="text-body-foreground">
            <motion.path
                d={pathData(line)}
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: draw ? 0 : 1 }}
                animate={{ pathLength: 1 }}
                transition={tween(m, 0.8)}
            />
            <motion.polygon points={head} fill="currentColor" initial={{ opacity: draw ? 0 : 1 }} animate={{ opacity: 1 }} transition={tween(m, 0.15, 0.7)} />
        </motion.g>
    );
};

/** Where along a path, as a fraction of its length, each of its points is. */
const fractions = (path: readonly Point[]): number[] => {
    const total = polylineLength([...path]) || 1;
    let run = 0;
    return path.map((p, i) => {
        if (i) run += Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y);
        return run / total;
    });
};

/** The dashed way a sent thing goes. */
const Track = ({ edge }: { edge: SceneEdge }) => (
    <motion.path d={pathData(edge.path)} fill="none" stroke="#c2410c" strokeOpacity={0.55} strokeWidth={2.5} strokeDasharray="2 8" strokeLinecap="round" strokeLinejoin="round" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
);

/** A sent thing: a pill that travels along the way of its arrow. With less movement it sits in the middle of the way. */
const Token = ({ edge, m }: { edge: SceneEdge; m: Motion }) => {
    const times = fractions(edge.path);
    const xs = edge.path.map((p) => p.x);
    const ys = edge.path.map((p) => p.y);
    const mid = edge.path[Math.floor((edge.path.length - 1) / 2)];
    const still = m.reduced;
    const run = { duration: 1.5 / m.speed, delay: 0.3 / m.speed, times, ease: 'linear' as const };
    return (
        <motion.div
            className="absolute left-0 top-0"
            initial={still ? { x: mid.x, y: mid.y, opacity: 1 } : { x: xs[0], y: ys[0], opacity: 0 }}
            animate={still ? { x: mid.x, y: mid.y, opacity: 1 } : { x: xs, y: ys, opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={still ? { duration: 0 } : { x: run, y: run, opacity: { duration: 0.3, delay: 0.3 / m.speed } }}
        >
            <span className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[#c2410c] px-3 py-1 font-semibold text-white shadow-md" style={{ fontSize: FONT.body, lineHeight: `${LINE.body}px` }}>
                {edge.label}
            </span>
        </motion.div>
    );
};

const SceneView = ({ layout, scene, animate, reduced, speed, arrangement = '', hidden = false }: SceneViewProps) => {
    const m: Motion = { live: animate, reduced, speed };
    // when the things are arranged anew they glide, and the arrows are drawn in again once they have arrived
    const [arranged, setArranged] = useState({ key: arrangement, epoch: 0, at: 0 });
    if (arranged.key !== arrangement) setArranged({ key: arrangement, epoch: arranged.epoch + 1, at: Date.now() });
    const { epoch } = arranged;
    const again = epoch > 0 && !reduced && Date.now() - arranged.at < 1500;
    const edgeViews = new Map(scene.edges.map((e) => [e.id, e]));
    const connects = layout.edges.filter((e) => e.kind === 'connect' && edgeViews.has(e.id));
    const sends = layout.edges.filter((e) => e.kind === 'send' && scene.sends.includes(e.id));
    return (
        <div aria-hidden className={`pointer-events-none absolute left-0 top-0 size-px select-none overflow-visible${hidden ? ' invisible' : ''}`}>
            <svg width={1} height={1} className="absolute left-0 top-0 overflow-visible" fill="none">
                {connects.map((e) => (
                    <Arrow key={`${e.id}@${epoch}`} again={again} edge={e} entering={edgeViews.get(e.id)!.entering} dim={edgeViews.get(e.id)!.dim} m={m} />
                ))}
                <AnimatePresence>
                    {sends.map((e) => (
                        <Track key={e.id} edge={e} />
                    ))}
                </AnimatePresence>
            </svg>
            {layout.nodes.map((node) => {
                const view = scene.nodes[node.id];
                if (!view) return null;
                switch (node.kind) {
                    case 'card':
                        return <CardView key={node.id} node={node} view={view} m={m} />;
                    case 'panel':
                        return <PanelView key={node.id} node={node} view={view} m={m} />;
                    case 'picture':
                        return <PictureView key={node.id} node={node} view={view} m={m} hold={false} />;
                    case 'strip':
                        return <StripView key={node.id} node={node} view={view} scene={scene} m={m} />;
                    case 'write':
                        return <WriteView key={node.id} node={node} view={view} scene={scene} m={m} />;
                    case 'compare':
                        return <CompareView key={node.id} node={node} view={view} scene={scene} m={m} />;
                }
            })}
            <AnimatePresence>
                {sends.map((e) => (
                    <Token key={e.id} edge={e} m={m} />
                ))}
            </AnimatePresence>
            {connects.map((e) => {
                if (!e.labelRect || !e.label) return null;
                const dim = edgeViews.get(e.id)!.dim;
                return (
                    <motion.span
                        key={`label-${e.id}@${epoch}`}
                        style={boxStyle(e.labelRect)}
                        className="grid place-items-center whitespace-nowrap rounded-full border border-border-strong bg-card font-medium text-body-foreground shadow-sm"
                        initial={again || (edgeViews.get(e.id)!.entering && animate && !reduced) ? { opacity: 0 } : false}
                        animate={{ opacity: dim ? DIM : 1 }}
                        transition={again ? tween(m, 0.35, 0.8) : tween(m, 0.3, 0.6)}
                    >
                        <span style={{ fontSize: FONT.body }}>{e.label}</span>
                    </motion.span>
                );
            })}
        </div>
    );
};

export default memo(SceneView);
