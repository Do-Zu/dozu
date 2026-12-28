'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { NodeToolbar, Position, type Node, type NodeProps } from '@xyflow/react';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { clampText, MAX_TEXT } from './boardStore';
import { ITEM_COLOR_VALUE } from './colors';
import { itemBounds } from './geometry';
import { NO_DRAG, NO_DRAG_WHEEL, useBoardUi } from './BoardUi';
import { focusAfterNoteEnds, textEditKeyIntent, type NoteEnd } from './keys';
import { ITEM_COLORS, type ItemColor, type LearnerItem, type TextItem } from './types';

export interface ItemData extends Record<string, unknown> {
    item: LearnerItem;
    toolbarBelow: boolean;
    toolbarAlign: 'start' | 'center' | 'end';
}

/** A text being typed that has no item yet: it is added when the learner is done. */
export interface DraftTextData extends Record<string, unknown> {
    color: ItemColor;
    toolbarBelow: boolean;
    toolbarAlign: 'start' | 'center' | 'end';
}

export type ItemNodeType = Node<ItemData, 'item'>;
export type TextNodeType = Node<ItemData, 'text'>;
export type DraftTextNodeType = Node<DraftTextData, 'draftText'>;

const STROKE = 2.5;
const MARKER_STROKE = 5;
const HEAD = 14;

const head = (x: number, y: number, a: number): string =>
    `M ${x - HEAD * Math.cos(a - 0.5)} ${y - HEAD * Math.sin(a - 0.5)} L ${x} ${y} L ${x - HEAD * Math.cos(a + 0.5)} ${y - HEAD * Math.sin(a + 0.5)}`;

/** The outline of a shape, an arrow or a stroke, in board coordinates. */
export const itemPath = (item: Exclude<LearnerItem, TextItem>): string => {
    switch (item.kind) {
        case 'rect':
            return `M ${item.x} ${item.y} h ${item.w} v ${item.h} h ${-item.w} Z`;
        case 'ellipse': {
            const rx = item.w / 2;
            const ry = item.h / 2;
            const cy = item.y + ry;
            return `M ${item.x} ${cy} A ${rx} ${ry} 0 1 1 ${item.x + item.w} ${cy} A ${rx} ${ry} 0 1 1 ${item.x} ${cy} Z`;
        }
        case 'arrow':
            return `M ${item.x1} ${item.y1} L ${item.x2} ${item.y2} ${head(item.x2, item.y2, Math.atan2(item.y2 - item.y1, item.x2 - item.x1))}`;
        case 'marker': {
            const p = item.points;
            if (p.length < 2) return `M ${p[0][0]} ${p[0][1]} l 0.1 0`;
            if (p.length === 2) return `M ${p[0][0]} ${p[0][1]} L ${p[1][0]} ${p[1][1]}`;
            let d = `M ${p[0][0]} ${p[0][1]}`;
            for (let k = 1; k < p.length - 1; k++) d += ` Q ${p[k][0]} ${p[k][1]} ${(p[k][0] + p[k + 1][0]) / 2} ${(p[k][1] + p[k + 1][1]) / 2}`;
            return `${d} L ${p[p.length - 1][0]} ${p[p.length - 1][1]}`;
        }
    }
};

const strokeOf = (item: LearnerItem) => (item.kind === 'marker' ? MARKER_STROKE : STROKE);

/** What a drawn item looks like, for the node and for the preview while it is being drawn. */
export const ItemShape = ({ item, glow = false, hit = false }: { item: Exclude<LearnerItem, TextItem>; glow?: boolean; hit?: boolean }) => {
    const d = itemPath(item);
    return (
        <>
            {glow && <path d={d} stroke="hsl(var(--brand))" strokeWidth={12} opacity={0.25} />}
            <path d={d} stroke={ITEM_COLOR_VALUE[item.color]} strokeWidth={strokeOf(item)} />
            {hit && <path d={d} stroke="transparent" strokeWidth={18} style={{ pointerEvents: 'stroke' }} />}
        </>
    );
};

/** The bar with the colours and the bin, beside an own item. */
const OwnToolbar = ({ item, below, align }: { item: LearnerItem; below: boolean; align: 'start' | 'center' | 'end' }) => {
    const t = useTranslations('whiteboard');
    const ui = useBoardUi();
    return (
        <NodeToolbar isVisible position={below ? Position.Bottom : Position.Top} align={align} offset={10} className={NO_DRAG}>
            <div className="flex items-center whitespace-nowrap rounded-xl border bg-popover p-1 text-popover-foreground shadow-md">
                <span className="pl-2.5 pr-1.5 text-sm-compact text-muted-foreground">{t('yours')}</span>
                {ITEM_COLORS.map((c) => (
                    <Button
                        key={c}
                        type="button"
                        variant="ghost"
                        size="icon"
                        className={cn('size-11 rounded-lg', item.color === c && 'bg-muted')}
                        aria-label={t(`colors.${c}`)}
                        aria-pressed={item.color === c}
                        title={t(`colors.${c}`)}
                        onClick={() => ui.setItemColor(item.id, c)}
                    >
                        <span className="!size-[18px] rounded-full" style={{ background: ITEM_COLOR_VALUE[c] }} />
                    </Button>
                ))}
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 rounded-lg"
                    aria-label={t('delete')}
                    title={t('delete')}
                    onClick={() => ui.deleteItem(item.id)}
                >
                    <Trash2 aria-hidden />
                </Button>
            </div>
        </NodeToolbar>
    );
};

/** A rectangle, circle, arrow or marker stroke. Only its line takes the pointer, so what lies under it stays reachable. */
export const ItemNode = memo(({ data, selected }: NodeProps<ItemNodeType>) => {
    const ui = useBoardUi();
    const item = data.item as Exclude<LearnerItem, TextItem>;
    const b = itemBounds(item);
    return (
        <>
            {selected && ui.tool === 'select' && <OwnToolbar item={item} below={data.toolbarBelow} align={data.toolbarAlign} />}
            <svg
                aria-hidden
                width={Math.max(1, b.w)}
                height={Math.max(1, b.h)}
                className="pointer-events-none overflow-visible"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <g transform={`translate(${-b.x} ${-b.y})`}>
                    <ItemShape item={item} glow={selected} hit={ui.tool === 'select'} />
                </g>
            </svg>
        </>
    );
});
ItemNode.displayName = 'ItemNode';

/** The box a person types into. Enter and Escape end it, unless an input method is composing a character. */
const TextEditor = ({ initial, color, onDone }: { initial: string; color: ItemColor; onDone: (text: string, refocus: 'now' | 'if-idle' | 'never') => void }) => {
    const t = useTranslations('whiteboard');
    const ref = useRef<HTMLTextAreaElement>(null);
    const [value, setValue] = useState(initial);
    const composing = useRef(false);
    const done = useRef(false);

    // Focus the box once it can take it. React Flow keeps a node hidden until it has measured it, and a hidden
    // element ignores focus(), so the try is repeated for a short while.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        let frame = 0;
        let tries = 0;
        const grab = () => {
            el.focus({ preventScroll: true });
            if (document.activeElement === el) {
                el.setSelectionRange(el.value.length, el.value.length);
            } else if (tries++ < 60) {
                frame = requestAnimationFrame(grab);
            }
        };
        frame = requestAnimationFrame(grab);
        return () => cancelAnimationFrame(frame);
    }, []);

    const finish = (text: string, end: NoteEnd) => {
        if (done.current) return;
        done.current = true;
        onDone(clampText(text), focusAfterNoteEnds(end));
    };

    const rows = Math.max(
        1,
        value.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(Array.from(line).length / 24)), 0),
    );
    const count = Array.from(value).length;

    return (
        <div className={cn(NO_DRAG_WHEEL, 'relative')}>
            <textarea
                ref={ref}
                aria-label={t('textInput')}
                value={value}
                rows={rows}
                spellCheck={false}
                onChange={(e) => {
                    // while an input method is building a character the text is left alone, so the character is not broken
                    setValue(composing.current ? e.target.value : clampText(e.target.value));
                }}
                onCompositionStart={() => {
                    composing.current = true;
                }}
                onCompositionEnd={(e) => {
                    composing.current = false;
                    setValue(clampText(e.currentTarget.value));
                }}
                onBlur={(e) => {
                    const to = e.relatedTarget as HTMLElement | null;
                    finish(e.currentTarget.value, { by: 'blur', focusWentTo: !to ? 'nothing' : to.closest('[data-whiteboard]') ? 'board' : 'other' });
                }}
                onKeyDown={(e) => {
                    e.stopPropagation();
                    if (textEditKeyIntent({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode }) === 'commit') {
                        e.preventDefault();
                        finish(e.currentTarget.value, { by: 'key' });
                    }
                }}
                className="box-border block w-[220px] resize-none overflow-hidden rounded-lg border-2 border-brand bg-background px-2 py-1.5 text-base font-medium leading-[22px] outline-none"
                style={{ color: ITEM_COLOR_VALUE[color] }}
            />
            {count >= MAX_TEXT - 100 && (
                <span aria-live="polite" className="absolute -bottom-5 right-1 text-xs text-muted-foreground">
                    {t('textCount', { count, max: MAX_TEXT })}
                </span>
            )}
        </div>
    );
};

export const TextNode = memo(({ data, selected }: NodeProps<TextNodeType>) => {
    const t = useTranslations('whiteboard');
    const ui = useBoardUi();
    const item = data.item as TextItem;
    if (ui.editingId === item.id) return <TextEditor initial={item.text} color={item.color} onDone={(text, refocus) => ui.commitText(item.id, text, refocus)} />;
    return (
        <>
            {selected && ui.tool === 'select' && <OwnToolbar item={item} below={data.toolbarBelow} align={data.toolbarAlign} />}
            <div
                aria-label={t('yourText', { text: item.text })}
                onDoubleClick={() => ui.tool === 'select' && ui.beginEdit(item.id)}
                className={cn(
                    'w-max max-w-[220px] whitespace-pre-wrap break-words rounded-lg px-2.5 py-2 text-left text-base font-medium leading-[22px]',
                    selected && 'outline outline-2 outline-offset-2 outline-brand',
                )}
                style={{ color: ITEM_COLOR_VALUE[item.color] }}
            >
                {item.text}
            </div>
        </>
    );
});
TextNode.displayName = 'TextNode';

export const DraftTextNode = memo(({ data }: NodeProps<DraftTextNodeType>) => {
    const ui = useBoardUi();
    return <TextEditor initial="" color={data.color} onDone={(text, refocus) => ui.commitText(null, text, refocus)} />;
});
DraftTextNode.displayName = 'DraftTextNode';
