'use client';

import { Eraser, MousePointer2, MoveUpRight, Pencil, Redo2, Scan, Square, Circle, Type, Undo2, Minus, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ITEM_COLOR_VALUE } from './colors';
import { ITEM_COLORS, type ItemColor, type Tool } from './types';

const TOOLS: { id: Tool; icon: typeof Type }[] = [
    { id: 'select', icon: MousePointer2 },
    { id: 'text', icon: Type },
    { id: 'rect', icon: Square },
    { id: 'ellipse', icon: Circle },
    { id: 'arrow', icon: MoveUpRight },
    { id: 'marker', icon: Pencil },
    { id: 'eraser', icon: Eraser },
];

const bar = 'pointer-events-auto flex items-center gap-0.5 rounded-xl border bg-popover p-1 text-popover-foreground shadow-md';
const squareRegular = 'size-11 rounded-lg';
/** On a narrow board: 36 px targets, still well above the 24 px a pointer needs, so the bars fit on one row. */
const squareCompact = 'size-9 rounded-lg';

export const ToolPalette = ({
    tool,
    color,
    canUndo,
    canRedo,
    showColors,
    compact,
    onTool,
    onColor,
    onUndo,
    onRedo,
}: {
    tool: Tool;
    color: ItemColor;
    canUndo: boolean;
    canRedo: boolean;
    showColors: boolean;
    compact: boolean;
    onTool(tool: Tool): void;
    onColor(color: ItemColor): void;
    onUndo(): void;
    onRedo(): void;
}) => {
    const t = useTranslations('whiteboard');
    const square = compact ? squareCompact : squareRegular;
    return (
        <div className="flex flex-col items-start gap-2">
            {showColors && (
                <div role="group" aria-label={t('colors.label')} className={bar}>
                    {ITEM_COLORS.map((c) => (
                        <Button
                            key={c}
                            type="button"
                            variant="ghost"
                            size="icon"
                            className={cn(square, color === c && 'bg-muted')}
                            aria-label={t(`colors.${c}`)}
                            aria-pressed={color === c}
                            title={t(`colors.${c}`)}
                            onClick={() => onColor(c)}
                        >
                            <span className="!size-[18px] rounded-full" style={{ background: ITEM_COLOR_VALUE[c] }} />
                        </Button>
                    ))}
                </div>
            )}
            <div role="toolbar" aria-label={t('toolsLabel')} className={bar}>
                {/* eslint-disable-next-line @typescript-eslint/naming-convention -- a component taken from the list */}
                {TOOLS.map(({ id, icon: Icon }) => (
                    <Button
                        key={id}
                        type="button"
                        variant={tool === id ? 'default' : 'ghost'}
                        size="icon"
                        className={square}
                        aria-label={t(`tools.${id}`)}
                        aria-pressed={tool === id}
                        title={t(`tools.${id}`)}
                        onClick={() => onTool(id)}
                    >
                        <Icon aria-hidden />
                    </Button>
                ))}
                <span aria-hidden className="mx-1 h-6 w-px bg-border" />
                <Button type="button" variant="ghost" size="icon" className={square} aria-label={t('tools.undo')} title={t('tools.undo')} disabled={!canUndo} onClick={onUndo}>
                    <Undo2 aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon" className={square} aria-label={t('tools.redo')} title={t('tools.redo')} disabled={!canRedo} onClick={onRedo}>
                    <Redo2 aria-hidden />
                </Button>
            </div>
        </div>
    );
};

export const ZoomPanel = ({ percent, compact, onIn, onOut, onFit }: { percent: number; compact: boolean; onIn(): void; onOut(): void; onFit(): void }) => {
    const t = useTranslations('whiteboard');
    const square = compact ? squareCompact : squareRegular;
    return (
        <div role="toolbar" aria-label={t('zoomLabel')} className={bar}>
            <Button type="button" variant="ghost" size="icon" className={square} aria-label={t('zoomOut')} title={t('zoomOut')} onClick={onOut}>
                <Minus aria-hidden />
            </Button>
            <span role="status" aria-label={t('zoomLevel', { percent })} className="min-w-11 text-center text-sm-compact tabular-nums text-body-foreground">
                {percent}%
            </span>
            <Button type="button" variant="ghost" size="icon" className={square} aria-label={t('zoomIn')} title={t('zoomIn')} onClick={onIn}>
                <Plus aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon" className={square} aria-label={t('fit')} title={t('fit')} onClick={onFit}>
                <Scan aria-hidden />
            </Button>
        </div>
    );
};
