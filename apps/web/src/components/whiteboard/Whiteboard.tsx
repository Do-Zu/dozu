'use client';

import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import {
    applyNodeChanges,
    Background,
    BackgroundVariant,
    Panel,
    ReactFlow,
    ReactFlowProvider,
    ViewportPortal,
    useReactFlow,
    useNodesInitialized,
    useStore as useFlowStore,
    type NodeChange,
    type NodeTypes,
    type EdgeTypes,
} from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { useStore } from 'zustand';
import { cn } from '@/lib/utils';
import { BoardUiProvider, type BoardUiValue } from './BoardUi';
import { clampText, type BoardStore } from './boardStore';
import { barsRoom, FIT_TOP, fitPadding, unionOf, viewToShow } from './fit';
import { distanceToItem, itemBounds, moveItemTo, simplifyStroke } from './geometry';
import { boardKeyIntent, focusIsIdle } from './keys';
import { layoutBoard, partOrder, partRects, readingOrder } from './layout';
import LinkEdge, { type LinkEdgeType } from './LinkEdge';
import PartNode, { type PartNodeType } from './PartNode';
import SceneNode, { SceneContentProvider, type SceneNodeType } from './SceneNode';
import { DraftTextNode, ItemNode, ItemShape, TextNode, type DraftTextNodeType, type ItemNodeType, type TextNodeType } from './ItemNodes';
import { sourceLabel } from './sourceLabel';
import { ToolPalette, ZoomPanel } from './Toolbars';
import { ITEM_COLORS, type Rect, type BoardView, type ItemColor, type LearnerItem, type LearnerItemDraft, type Point, type TextItem, type Tool } from './types';

type AppNode = PartNodeType | ItemNodeType | TextNodeType | DraftTextNodeType | SceneNodeType;
type Drawn = Exclude<LearnerItem, TextItem>;

const nodeTypes: NodeTypes = { part: PartNode, item: ItemNode, text: TextNode, draftText: DraftTextNode, scene: SceneNode };
const edgeTypes: EdgeTypes = { link: LinkEdge };

const FIT = { minZoom: 0.25, maxZoom: 1.15 };
/** Below this width the tools and the zoom bar use smaller buttons, so both stay on one row and leave the parts more room. */
const COMPACT_BELOW = 760;
/** How far from the top of the board the bar of a selected thing would be cut off, so it goes below instead. */
const TOOLBAR_ROOM = 76;
/** About half the width of the bar of a selected thing, to keep it inside the board. */
const TOOLBAR_HALF = 175;
const DEFAULT_SHAPE = { w: 140, h: 80 };
const ERASER_RADIUS = 12;
const PAN_STEP = 4;

const round = (n: number) => Math.round(n * 10) / 10;

const TOOL_CURSOR: Record<Tool, string> = {
    select: '',
    text: '[&_.react-flow__pane]:!cursor-text [&_.react-flow__node]:!cursor-text',
    rect: '[&_.react-flow__pane]:!cursor-crosshair [&_.react-flow__node]:!cursor-crosshair',
    ellipse: '[&_.react-flow__pane]:!cursor-crosshair [&_.react-flow__node]:!cursor-crosshair',
    arrow: '[&_.react-flow__pane]:!cursor-crosshair [&_.react-flow__node]:!cursor-crosshair',
    marker: '[&_.react-flow__pane]:!cursor-crosshair [&_.react-flow__node]:!cursor-crosshair',
    eraser: '[&_.react-flow__pane]:!cursor-cell [&_.react-flow__node]:!cursor-cell',
};

/** The free part of the board, in pixels: the board's size less the room the bars and the credit take at the edges. */
export interface SceneViewport {
    w: number;
    h: number;
    top: number;
    bottom: number;
    left: number;
    right: number;
}

/** Where the board's origin is on the screen and the zoom, as React Flow keeps a viewport. */
export interface SceneCamera {
    x: number;
    y: number;
    zoom: number;
}

/**
 * What a tutor draws on the board besides its parts: content in board coordinates, and where the camera should look.
 * The camera is the tutor's: it moves when `view.key` changes, and again when the board is resized, until the learner moves the view.
 */
export interface WhiteboardScene {
    content: ReactNode;
    view: {
        /** A new key sends the camera to `compute`'s answer, and hands the view back to the tutor after the learner moved it. */
        key: string | number;
        /** The camera cuts instead of moving (reduced motion). */
        instant?: boolean;
        compute: (viewport: SceneViewport) => SceneCamera;
    };
    /**
     * Where the learner's drawings are shown when the scene has moved its things (the final picture): `show` says how far to
     * move a drawing with these stored bounds, `keep` how far to move one drawn or moved in that view to store it. The
     * stored places never change by showing; they change only by what the learner draws or moves.
     */
    follow?: { show(bounds: Rect): Point; keep(bounds: Rect): Point };
    /** Everything the tutor has on the board now, in board coordinates: "Show the whole board" shows it with the learner's drawings. */
    bounds?: Rect;
    /** Called with the camera the tutor asked for, so anything drawn over the board can aim at where a thing will be. */
    onCamera?: (camera: SceneCamera) => void;
}

export interface WhiteboardProps {
    board: BoardView;
    /** The learner's items, the parts they moved and the history. Kept by the caller, so it outlives this component. */
    store: BoardStore;
    /** The text of the box once the learner has answered. While it is empty the box shows a question mark. */
    filledWith?: string;
    /** "Ask about this" on a selected tutor part. */
    onAskAboutPart?: (partId: string) => void;
    /** Parts the latest answer lit up. They are marked by colour and by words, for a screen reader too. */
    litIds?: readonly string[];
    /** A tutor's scene under the learner's marks, with its own camera. The parts are not shown with it, so pass an empty board. */
    scene?: WhiteboardScene;
    /** The drawing tools. They are hidden while the tutor speaks, and the chosen tool goes back to select. */
    showTools?: boolean;
    /** The zoom bar. The tutor hides it while a question waits and while the sentence that helps is told. */
    showZoom?: boolean;
    className?: string;
}

interface Gesture {
    tool: Tool;
    start: Point;
    points: [number, number][];
    last: Point;
}

const makeDraft = (tool: Tool, color: ItemColor, from: Point, to: Point, points: [number, number][]): Drawn => {
    if (tool === 'marker') return { id: 'draft', kind: 'marker', color, points };
    if (tool === 'arrow') return { id: 'draft', kind: 'arrow', color, x1: from.x, y1: from.y, x2: to.x, y2: to.y };
    return {
        id: 'draft',
        kind: tool === 'ellipse' ? 'ellipse' : 'rect',
        color,
        x: Math.min(from.x, to.x),
        y: Math.min(from.y, to.y),
        w: Math.abs(to.x - from.x),
        h: Math.abs(to.y - from.y),
    };
};

const Board = ({ board, store, filledWith, onAskAboutPart, litIds, scene, showTools = true, showZoom = true, className }: WhiteboardProps) => {
    const t = useTranslations('whiteboard');
    const rf = useReactFlow();
    const stored = useStore(store, (s) => s.items);
    const moved = useStore(store, (s) => s.moved);
    const selectedId = useStore(store, (s) => s.selectedId);
    const tool = useStore(store, (s) => s.tool);
    const color = useStore(store, (s) => s.color);
    const full = useStore(store, (s) => s.full);
    const canUndo = useStore(store, (s) => s.past.length > 0);
    const canRedo = useStore(store, (s) => s.future.length > 0);
    const zoomPercent = useFlowStore((s) => Math.round(s.transform[2] * 100));
    const compact = useFlowStore((s) => s.width > 0 && s.width < COMPACT_BELOW);
    // where the bar of the selected thing goes: above it, or below when there is no room, and kept inside the board
    const toolbarSpot = useFlowStore((s) => {
        const n = selectedId ? s.nodeLookup.get(selectedId) : undefined;
        if (!n) return 'top center';
        const [tx, ty, z] = s.transform;
        const middle = n.internals.positionAbsolute.x * z + tx + ((n.measured.width ?? 0) * z) / 2;
        const side = middle - TOOLBAR_HALF < 8 ? 'start' : middle + TOOLBAR_HALF > s.width - 8 ? 'end' : 'center';
        return `${n.internals.positionAbsolute.y * z + ty < TOOLBAR_ROOM ? 'bottom' : 'top'} ${side}`;
    });
    const toolbarBelow = toolbarSpot.startsWith('bottom');
    const toolbarAlign = toolbarSpot.split(' ')[1] as 'start' | 'center' | 'end';

    const wrapRef = useRef<HTMLDivElement>(null);
    const barsRef = useRef<HTMLDivElement>(null);
    const touched = useRef(false);
    const gesture = useRef<Gesture | null>(null);
    const draftRef = useRef<Drawn | null>(null);
    const frame = useRef(0);
    const dragFrom = useRef<{ id: string; x: number; y: number } | null>(null);
    const [draft, setDraft] = useState<Drawn | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [draftText, setDraftText] = useState<{ x: number; y: number; color: ItemColor } | null>(null);

    const base = useMemo(() => layoutBoard(board), [board]);
    const order = useMemo(() => partOrder(board), [board]);
    const reading = useMemo(() => readingOrder(base), [base]);
    const rects = useMemo(() => partRects(base, moved), [base, moved]);

    const hasScene = !!scene;
    const follow = scene?.follow;
    // what the learner sees: the stored drawings, moved with the things when the scene has moved them
    const items = useMemo(() => {
        if (!follow) return stored;
        return stored.map((item) => {
            const b = itemBounds(item);
            const d = follow.show(b);
            return d.x || d.y ? moveItemTo(item, { x: b.x + d.x, y: b.y + d.y }) : item;
        });
    }, [stored, follow]);
    const itemsRef = useRef(items);
    useEffect(() => {
        itemsRef.current = items;
    });
    const followRef = useRef(follow);
    useEffect(() => {
        followRef.current = follow;
    });
    /** Adds a drawing as the learner made it in this view, stored where it is by the same thing in the steps' layout. */
    const addItem = useCallback(
        (draft: LearnerItemDraft) => {
            const f = followRef.current;
            let kept = draft;
            if (f) {
                const whole = { ...draft, id: 'draft' } as LearnerItem;
                const b = itemBounds(whole);
                const d = f.keep(b);
                if (d.x || d.y) kept = moveItemTo(whole, { x: b.x + d.x, y: b.y + d.y }) as LearnerItemDraft;
            }
            return store.getState().addItem(kept);
        },
        [store],
    );
    /** Where to store a drawing that is at this place in this view. */
    const storedPlace = (id: string, at: Point): Point => {
        const item = itemsRef.current.find((i) => i.id === id);
        if (!follow || !item) return at;
        const b = itemBounds(item);
        const d = follow.keep({ x: at.x, y: at.y, w: b.w, h: b.h });
        return { x: at.x + d.x, y: at.y + d.y };
    };
    const sceneRef = useRef(scene);
    useEffect(() => {
        sceneRef.current = scene;
    });

    const derived = useMemo<AppNode[]>(() => {
        const out: AppNode[] = [];
        if (hasScene) {
            out.push({
                id: 'scene',
                type: 'scene',
                position: { x: 0, y: 0 },
                data: {},
                zIndex: 0,
                draggable: false,
                selectable: false,
                focusable: false,
                style: { pointerEvents: 'none' },
            });
        }
        const byId = new Map(board.parts.map((p) => [p.id, p]));
        const rectById = new Map(rects.map((r) => [r.id, r.rect]));
        const interactive = tool === 'select';
        for (const id of reading) {
            const part = byId.get(id);
            const rect = rectById.get(id);
            if (!part || !rect) continue;
            const isSlot = id === board.slotPartId;
            const title = board.shape === 'steps' && !isSlot ? `${order.indexOf(id) + 1}. ${part.title}` : part.title;
            const source = sourceLabel(part, t);
            const lit = !!litIds?.includes(id);
            const label = [isSlot && !filledWith ? t('emptyBox') : [isSlot ? t('filledBox', { title: filledWith ?? '' }) : title, isSlot ? '' : part.note, source].filter(Boolean).join(', '), lit ? t('litPart') : ''].filter(Boolean).join(', ');
            out.push({
                id,
                type: 'part',
                position: { x: rect.x, y: rect.y },
                draggable: interactive,
                selectable: interactive,
                focusable: true,
                selected: selectedId === id,
                ariaLabel: label,
                data: {
                    part,
                    title,
                    isSlot,
                    filledWith,
                    lit,
                    size: { w: rect.w, h: rect.h },
                    toolbarBelow: selectedId === id && toolbarBelow,
                    toolbarAlign,
                    links: board.links
                        .filter((l) => l.from === id && byId.has(l.to))
                        .map((l) => ({ label: l.label, to: l.to === board.slotPartId && !filledWith ? t('emptyBox') : byId.get(l.to)!.title })),
                },
            });
        }
        for (const item of items) {
            const b = itemBounds(item);
            const common = {
                id: item.id,
                position: { x: b.x, y: b.y },
                draggable: interactive && editingId !== item.id,
                selectable: interactive,
                focusable: true,
                selected: selectedId === item.id,
                zIndex: 10,
                ariaLabel: item.kind === 'text' ? t('yourText', { text: item.text }) : t(`itemKind.${item.kind}`),
            };
            const data = { item, toolbarBelow: selectedId === item.id && toolbarBelow, toolbarAlign };
            if (item.kind === 'text') out.push({ ...common, type: 'text', data });
            else out.push({ ...common, type: 'item', data, style: { pointerEvents: 'none' } });
        }
        if (draftText) {
            out.push({
                id: 'draft-text',
                type: 'draftText',
                position: { x: draftText.x, y: draftText.y },
                zIndex: 20,
                draggable: false,
                selectable: false,
                focusable: false,
                // React Flow turns pointer events off for a node that cannot be dragged or selected; the box needs them
                style: { pointerEvents: 'all' },
                data: { color: draftText.color, toolbarBelow: false, toolbarAlign: 'center' },
            });
        }
        return out;
    }, [board, rects, reading, order, items, selectedId, tool, filledWith, litIds, editingId, draftText, toolbarBelow, toolbarAlign, hasScene, t]);

    const [nodes, setNodes] = useState<AppNode[]>(derived);
    useEffect(() => {
        // the store is the truth; what the browser measured about a node is kept
        setNodes((prev) => {
            const measured = new Map(prev.map((n) => [n.id, n.measured]));
            return derived.map((n) => {
                const m = measured.get(n.id);
                return m ? { ...n, measured: m } : n;
            });
        });
    }, [derived]);

    const edges = useMemo<LinkEdgeType[]>(() => {
        const ids = new Set(board.parts.map((p) => p.id));
        return board.links
            .filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to)
            .map((l, i) => ({ id: `link-${i}`, type: 'link', source: l.from, target: l.to, data: { label: l.label }, selectable: false, focusable: false }));
    }, [board]);

    const onNodesChange = useCallback(
        (changes: NodeChange<AppNode>[]) => {
            setNodes((ns) => applyNodeChanges(changes, ns));
            const s = store.getState();
            if (s.tool !== 'select') return;
            for (const c of changes) {
                if (c.type !== 'select' || c.id === 'draft-text') continue;
                if (c.selected) s.select(c.id);
                else if (store.getState().selectedId === c.id) s.select(null);
            }
        },
        [store],
    );

    const thingPlace = useCallback(
        (id: string): Point | null => {
            const item = itemsRef.current.find((i) => i.id === id);
            if (item) {
                const b = itemBounds(item);
                return { x: b.x, y: b.y };
            }
            const r = rects.find((p) => p.id === id);
            return r ? { x: r.rect.x, y: r.rect.y } : null;
        },
        [rects],
    );

    const focusBoard = () => wrapRef.current?.focus({ preventScroll: true });

    const ui = useMemo<BoardUiValue>(
        () => ({
            tool,
            editingId,
            zoomPercent,
            canAsk: !!onAskAboutPart,
            askAbout: (id) => onAskAboutPart?.(id),
            beginEdit: (id) => {
                store.getState().select(id);
                setEditingId(id);
            },
            commitText: (id, text, refocus) => {
                const s = store.getState();
                const clean = clampText(text);
                if (id === null) {
                    if (draftText && clean.trim()) addItem({ kind: 'text', color: draftText.color, x: draftText.x, y: draftText.y, text: clean });
                    setDraftText(null);
                } else {
                    const cur = s.items.find((i) => i.id === id);
                    if (cur?.kind === 'text') {
                        if (!clean.trim()) s.removeItem(id);
                        else if (clean !== cur.text) s.updateItem(id, { text: clean });
                    }
                    setEditingId(null);
                }
                if (refocus === 'now') focusBoard();
                else if (refocus === 'if-idle') {
                    // a click into the video player also leaves focus "nowhere" for a moment: the board waits and looks
                    window.setTimeout(() => {
                        if (focusIsIdle(document.activeElement)) focusBoard();
                    }, 0);
                }
            },
            setItemColor: (id, c) => {
                store.getState().updateItem(id, { color: c });
                store.getState().setColor(c);
            },
            deleteItem: (id) => {
                store.getState().removeItem(id);
                focusBoard();
            },
        }),
        [tool, editingId, zoomPercent, onAskAboutPart, store, draftText, addItem],
    );

    /** How much of the bottom of the board the tools and the zoom bar cover now, on one row or two. */
    const bottomRoom = useCallback(() => {
        const wrap = wrapRef.current;
        const bars = barsRef.current;
        if (!wrap || !bars) return barsRoom(0, []);
        const tops = Array.from(bars.querySelectorAll('[role="toolbar"]'), (bar) => bar.getBoundingClientRect().top);
        return barsRoom(wrap.getBoundingClientRect().bottom, tops);
    }, []);

    /** The options for fitView, with the room at the bottom taken from where the bars really are. */
    const fitOptions = useCallback(
        (duration: number) => ({ ...FIT, padding: fitPadding(bottomRoom(), wrapRef.current?.clientHeight ?? 0), duration }),
        [bottomRoom],
    );

    /** The tutor's camera: where the scene says to look, in the free part of the board. */
    const applyView = useCallback(
        (duration: number) => {
            const sc = sceneRef.current;
            const wrap = wrapRef.current;
            if (!sc || !wrap) return;
            const camera = sc.view.compute({ w: wrap.clientWidth, h: wrap.clientHeight, top: FIT_TOP, bottom: bottomRoom(), left: 12, right: 12 });
            void rf.setViewport(camera, { duration });
            sc.onCamera?.(camera);
        },
        [rf, bottomRoom],
    );

    // the first fit, once React Flow has measured the parts, with the bars where they really are
    const measured = useNodesInitialized();
    const firstFit = useRef(false);
    useEffect(() => {
        if (!measured || firstFit.current) return;
        firstFit.current = true;
        if (hasScene) applyView(0);
        else if (!touched.current) void rf.fitView(fitOptions(0));
    }, [measured, rf, fitOptions, hasScene, applyView]);

    // the tutor looks somewhere new: the camera moves (or cuts), and the view is the tutor's again
    const viewKey = scene?.view.key;
    useEffect(() => {
        if (viewKey === undefined) return;
        touched.current = false;
        applyView(sceneRef.current?.view.instant ? 0 : 700);
    }, [viewKey, applyView]);

    // the view: refit when the board is resized, the lesson is hidden or the bars change their rows, until the learner has moved the view
    useEffect(() => {
        const wrap = wrapRef.current;
        if (!wrap) return;
        const ro = new ResizeObserver(() => {
            if (touched.current) return;
            if (sceneRef.current) applyView(0);
            else void rf.fitView(fitOptions(0));
        });
        ro.observe(wrap);
        if (barsRef.current) ro.observe(barsRef.current);
        return () => ro.disconnect();
    }, [rf, fitOptions, applyView]);

    const zoom = (dir: 1 | -1) => {
        touched.current = true;
        void (dir > 0 ? rf.zoomIn({ duration: 120 }) : rf.zoomOut({ duration: 120 }));
    };
    const fit = () => {
        const sc = sceneRef.current;
        if (sc) {
            // everything on the board now, the learner's own marks too, and the view stays the learner's until the tutor looks somewhere new
            touched.current = true;
            const all = unionOf([...(sc.bounds ? [sc.bounds] : []), ...itemsRef.current.map(itemBounds)]);
            const wrap = wrapRef.current;
            if (all && wrap) void rf.setViewport(viewToShow(all, { w: wrap.clientWidth, h: wrap.clientHeight, top: FIT_TOP, bottom: bottomRoom(), left: 12, right: 12 }), { duration: 200 });
            return;
        }
        touched.current = false;
        void rf.fitView(fitOptions(200));
    };
    const undo = () => store.getState().undo();
    const redo = () => store.getState().redo();

    const flowPoint = (e: { clientX: number; clientY: number }): Point => rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });

    const centre = (): Point => {
        const r = wrapRef.current!.getBoundingClientRect();
        return rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + (r.height - bottomRoom()) / 2 });
    };

    /** The keyboard way to add what the pointer adds by dragging: a shape of the usual size, in the middle of the view. */
    const placeAtCentre = () => {
        const s = store.getState();
        if (s.full) return;
        const c = centre();
        const { w, h } = DEFAULT_SHAPE;
        if (s.tool === 'text') {
            s.setTool('select');
            setDraftText({ x: c.x - 100, y: c.y - 18, color: s.color });
        } else if (s.tool === 'rect' || s.tool === 'ellipse') {
            addItem({ kind: s.tool, color: s.color, x: round(c.x - w / 2), y: round(c.y - h / 2), w, h });
        } else if (s.tool === 'arrow') {
            addItem({ kind: 'arrow', color: s.color, x1: round(c.x - w / 2), y1: round(c.y), x2: round(c.x + w / 2), y2: round(c.y) });
        }
    };

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement;
        const inEditable = !!target.closest('textarea, input, [contenteditable="true"]');
        const intent = boardKeyIntent({
            key: e.key,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            shiftKey: e.shiftKey,
            altKey: e.altKey,
            isComposing: e.nativeEvent.isComposing,
            keyCode: e.keyCode,
            inEditable,
        });
        if (!intent) return;
        const s = store.getState();
        const onToolbar = !!target.closest('.react-flow__panel');
        const nodeEl = target.closest('.react-flow__node');
        const nodeId = nodeEl?.getAttribute('data-id') ?? null;
        switch (intent.type) {
            case 'undo':
                e.preventDefault();
                s.undo();
                return;
            case 'redo':
                e.preventDefault();
                s.redo();
                return;
            case 'zoomIn':
                e.preventDefault();
                zoom(1);
                return;
            case 'zoomOut':
                e.preventDefault();
                zoom(-1);
                return;
            case 'escape':
                if (s.tool !== 'select') s.setTool('select');
                else s.select(null);
                return;
        }
        // a colour key works from the tool buttons too: a mouse click on a tool leaves focus there
        if (intent.type === 'color') {
            const c = ITEM_COLORS[intent.index];
            const own = s.items.find((i) => i.id === s.selectedId);
            if (own) s.updateItem(own.id, { color: c });
            s.setColor(c);
            return;
        }
        if (onToolbar) return;
        switch (intent.type) {
            case 'delete':
                if (s.selectedId && s.items.some((i) => i.id === s.selectedId)) {
                    e.preventDefault();
                    s.removeItem(s.selectedId);
                }
                return;
            case 'enter': {
                // On a thing, Enter acts on it. On the board itself it acts on the selection, or places the shape of the chosen tool.
                const id = nodeId ?? (target === wrapRef.current && s.tool === 'select' ? s.selectedId : null);
                if (id) {
                    const own = s.items.find((i) => i.id === id);
                    if (!own) {
                        e.preventDefault();
                        onAskAboutPart?.(id);
                    } else if (own.kind === 'text') {
                        e.preventDefault();
                        ui.beginEdit(own.id);
                    }
                } else if (target === wrapRef.current) {
                    e.preventDefault();
                    placeAtCentre();
                }
                return;
            }
            case 'arrow': {
                e.preventDefault();
                touched.current = true;
                const id = s.selectedId;
                const at = id && s.tool === 'select' ? thingPlace(id) : null;
                if (id && at) s.moveTo(id, storedPlace(id, { x: at.x + intent.dx, y: at.y + intent.dy }), { join: 'keys' });
                else {
                    const vp = rf.getViewport();
                    void rf.setViewport({ ...vp, x: vp.x - intent.dx * PAN_STEP, y: vp.y - intent.dy * PAN_STEP });
                }
                return;
            }
        }
    };

    // Tab or a click on a thing selects it, so Delete, the arrows and Enter act on it
    const onFocus = (e: React.FocusEvent<HTMLDivElement>) => {
        const el = (e.target as HTMLElement).closest('.react-flow__node');
        const id = el?.getAttribute('data-id');
        if (id && id !== 'draft-text' && store.getState().tool === 'select' && store.getState().selectedId !== id) store.getState().select(id);
    };

    const scheduleDraft = () => {
        if (frame.current) return;
        frame.current = requestAnimationFrame(() => {
            frame.current = 0;
            setDraft(draftRef.current);
        });
    };

    /** Erases what the eraser touches between two pointer samples, so a fast sweep cannot skip over a thin line. */
    const eraseAlong = (from: Point, to: Point) => {
        const s = store.getState();
        const r = ERASER_RADIUS / rf.getZoom();
        const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (r / 2)));
        const hit = new Set<string>();
        for (let k = 0; k <= steps; k++) {
            const p = { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps };
            for (const item of itemsRef.current) {
                if (!hit.has(item.id) && distanceToItem(item, p) < r) hit.add(item.id);
            }
        }
        hit.forEach((id) => s.removeItem(id));
    };

    const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
        const s = store.getState();
        if (s.tool === 'select' || e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (!target.closest('.react-flow__renderer') || target.closest('textarea, button')) return;
        e.preventDefault();
        focusBoard();
        const p = flowPoint(e);
        if (s.tool === 'text') {
            if (s.full) return;
            s.setTool('select');
            setDraftText({ x: p.x, y: p.y - 18, color: s.color });
            return;
        }
        if (s.tool === 'eraser') {
            s.beginGesture();
            eraseAlong(p, p);
        } else {
            if (s.full) return;
            draftRef.current = makeDraft(s.tool, s.color, p, p, [[p.x, p.y]]);
            scheduleDraft();
        }
        gesture.current = { tool: s.tool, start: p, points: [[round(p.x), round(p.y)]], last: p };
        try {
            wrapRef.current?.setPointerCapture(e.pointerId);
        } catch {
            // the pointer is already gone: the gesture still ends on pointer up
        }
    };

    const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
        const g = gesture.current;
        if (!g) return;
        const p = flowPoint(e);
        if (g.tool === 'eraser') {
            eraseAlong(g.last, p);
            g.last = p;
            return;
        }
        if (g.tool === 'marker') {
            if (Math.hypot(p.x - g.last.x, p.y - g.last.y) * rf.getZoom() < 2) return;
            g.points.push([round(p.x), round(p.y)]);
            g.last = p;
        }
        draftRef.current = makeDraft(g.tool, store.getState().color, g.start, p, g.points);
        scheduleDraft();
    };

    const finishGesture = (e: PointerEvent<HTMLDivElement>) => {
        const g = gesture.current;
        if (!g) return;
        gesture.current = null;
        if (wrapRef.current?.hasPointerCapture?.(e.pointerId)) wrapRef.current.releasePointerCapture(e.pointerId);
        if (g.tool === 'eraser') {
            store.getState().endGesture();
            return;
        }
        const d = draftRef.current;
        draftRef.current = null;
        cancelAnimationFrame(frame.current);
        frame.current = 0;
        setDraft(null);
        if (!d) return;
        const { id: _id, ...item } = d;
        void _id;
        if (item.kind === 'marker') {
            const pts = simplifyStroke(g.points, 0.8);
            addItem({ ...item, points: pts.length > 1 ? pts : [pts[0], [pts[0][0] + 0.1, pts[0][1]]] });
        } else if (item.kind === 'arrow') {
            const long = Math.hypot(item.x2 - item.x1, item.y2 - item.y1) >= 6;
            addItem(
                long
                    ? { ...item, x1: round(item.x1), y1: round(item.y1), x2: round(item.x2), y2: round(item.y2) }
                    : { ...item, x1: round(g.start.x), y1: round(g.start.y), x2: round(g.start.x + DEFAULT_SHAPE.w), y2: round(g.start.y) },
            );
        } else {
            const small = item.w < 6 && item.h < 6;
            addItem(
                small
                    ? { ...item, x: round(g.start.x), y: round(g.start.y), ...DEFAULT_SHAPE }
                    : { ...item, x: round(item.x), y: round(item.y), w: round(item.w), h: round(item.h) },
            );
        }
    };

    const showColors = tool !== 'select' && tool !== 'eraser';

    // while the tutor speaks the drawing tools are away: a half-drawn thing is dropped and the tool goes back to select
    useEffect(() => {
        if (showTools) return;
        store.getState().setTool('select');
        // a shape left selected at a step end would keep its colour menu over the board while the tutor speaks
        store.getState().select(null);
        gesture.current = null;
        draftRef.current = null;
        setDraft(null);
        setDraftText(null);
    }, [showTools, store]);

    return (
        <div
            ref={wrapRef}
            role="group"
            data-whiteboard
            aria-label={t('label')}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onFocus={onFocus}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishGesture}
            onPointerCancel={finishGesture}
            className={cn(
                'relative h-full min-h-[240px] w-full overflow-hidden rounded-lg border bg-background outline-none focus-visible:ring-2 focus-visible:ring-ring',
                TOOL_CURSOR[tool],
                className,
            )}
            style={
                {
                    // eslint-disable-next-line @typescript-eslint/naming-convention -- CSS custom properties of React Flow
                    '--xy-background-color': 'hsl(var(--background))',
                    // eslint-disable-next-line @typescript-eslint/naming-convention -- CSS custom properties of React Flow
                    '--xy-background-pattern-color': 'hsl(var(--border-strong))',
                    touchAction: 'none',
                } as React.CSSProperties
            }
        >
            <BoardUiProvider value={ui}>
                <ReactFlow<AppNode, LinkEdgeType>
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    onNodesChange={onNodesChange}
                    minZoom={hasScene ? 0.1 : 0.25}
                    maxZoom={4}
                    panOnDrag={tool === 'select' ? true : [1]}
                    zoomOnDoubleClick={false}
                    nodesConnectable={false}
                    elevateNodesOnSelect={false}
                    deleteKeyCode={null}
                    selectionKeyCode={null}
                    multiSelectionKeyCode={null}
                    disableKeyboardA11y
                    nodeDragThreshold={3}
                    attributionPosition="top-right"
                    onMoveStart={(event) => {
                        if (event) touched.current = true;
                    }}
                    onPaneClick={() => store.getState().tool === 'select' && store.getState().select(null)}
                    onNodeDragStart={(_, node) => {
                        dragFrom.current = { id: node.id, x: node.position.x, y: node.position.y };
                        store.getState().select(node.id);
                    }}
                    onNodeDragStop={(_, node) => {
                        const from = dragFrom.current;
                        dragFrom.current = null;
                        if (from && (from.x !== node.position.x || from.y !== node.position.y)) store.getState().moveTo(node.id, storedPlace(node.id, node.position));
                    }}
                >
                    <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
                    <ViewportPortal>
                        {draft && (
                            <svg aria-hidden width={1} height={1} className="pointer-events-none absolute left-0 top-0 overflow-visible" fill="none" strokeLinecap="round" strokeLinejoin="round">
                                <ItemShape item={draft} />
                            </svg>
                        )}
                    </ViewportPortal>
                    {full && (
                        <Panel position="top-center">
                            <p role="status" className="rounded-xl border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground shadow-sm">
                                {t('full', { max: 200 })}
                            </p>
                        </Panel>
                    )}
                    {/* one row across the bottom; on a narrow board the zoom panel drops under the tools instead of covering them */}
                    <Panel ref={barsRef} position="bottom-left" className="!pointer-events-none !right-0 flex flex-wrap items-end justify-between gap-2">
                        {showTools ? (
                            <ToolPalette
                                tool={tool}
                                color={color}
                                canUndo={canUndo}
                                canRedo={canRedo}
                                showColors={showColors}
                                compact={compact}
                                onTool={(next) => store.getState().setTool(next)}
                                onColor={(c) => store.getState().setColor(c)}
                                onUndo={undo}
                                onRedo={redo}
                            />
                        ) : (
                            <span />
                        )}
                        {showZoom && <ZoomPanel compact={compact} percent={zoomPercent} onIn={() => zoom(1)} onOut={() => zoom(-1)} onFit={fit} />}
                    </Panel>
                </ReactFlow>
            </BoardUiProvider>
        </div>
    );
};

/** The whiteboard: React Flow with the tutor's parts, the learner's own marks and the tools. */
export const Whiteboard = (props: WhiteboardProps) => (
    <ReactFlowProvider>
        <SceneContentProvider value={props.scene?.content ?? null}>
            <Board {...props} />
        </SceneContentProvider>
    </ReactFlowProvider>
);

export default Whiteboard;
