'use client';

import { KeyboardEvent, PointerEvent, useRef, useState } from 'react';
import { Loader2, Minimize2, Save, Scaling } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { useNoteEditor } from '../../hooks/useNoteEditor';
import { clampPanelSize, PanelSize } from '../../utils/panelSize.utils';
import RichTextEditor from './RichTextEditor';

/** The sizes the Size button steps through; dragging sets any other. */
const SIZES: PanelSize[] = [
    { width: 420, height: 448 },
    { width: 560, height: 640 },
    { width: 320, height: 320 },
];
const KEY_STEP = 24;

// the window sits in the bottom right corner, so it grows from its top and left edges
const EDGES = [
    { x: 0, y: 1, className: 'inset-x-3 top-0 h-1.5 cursor-ns-resize' },
    { x: 1, y: 0, className: 'inset-y-3 left-0 w-1.5 cursor-ew-resize' },
    { x: 1, y: 1, className: 'left-0 top-0 size-4 cursor-nwse-resize' },
];

/**
 * The note in Picture-in-Picture Learning Mode: a window over the lesson page. It is drawn outside the tabs, so it stays when
 * another tab or the whiteboard takes their place.
 */
export default function FloatingNotes() {
    const t = useTranslations('topic.workspace.note');
    const { setIsPipMode } = useTopicWorkspace();
    const { content, setContent, save, saving } = useNoteEditor();
    const [preset, setPreset] = useState(0);
    const [size, setSize] = useState<PanelSize>(SIZES[0]!);
    const panel = useRef<HTMLElement>(null);
    const drag = useRef<{ pointerX: number; pointerY: number; size: PanelSize } | null>(null);

    // from what is on the screen, which the limits of a small window may have made less than what was asked
    const shownSize = (): PanelSize => ({ width: panel.current!.offsetWidth, height: panel.current!.offsetHeight });
    const resize = (next: PanelSize) =>
        setSize(clampPanelSize(next, { width: window.innerWidth, height: window.innerHeight }));

    const nextPreset = () => {
        const next = (preset + 1) % SIZES.length;
        setPreset(next);
        setSize(SIZES[next]!);
    };

    const startDrag = (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        // the pointer stays ours over the video, whose frame would otherwise swallow its moves
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerX: event.clientX, pointerY: event.clientY, size: shownSize() };
    };

    const moveDrag = (event: PointerEvent<HTMLDivElement>, x: number, y: number) => {
        const from = drag.current;
        if (!from) return;
        resize({
            width: from.size.width + x * (from.pointerX - event.clientX),
            height: from.size.height + y * (from.pointerY - event.clientY),
        });
    };

    const endDrag = () => {
        drag.current = null;
    };

    const resizeByKey = (event: KeyboardEvent) => {
        const [x, y] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [];
        if (x === undefined || y === undefined) return;
        event.preventDefault();
        const { width, height } = shownSize();
        resize({ width: width + x * KEY_STEP, height: height + y * KEY_STEP });
    };

    return (
        <section
            ref={panel}
            aria-label={t('title')}
            style={size}
            className="fixed bottom-6 right-6 z-40 flex max-h-[calc(100vh-3rem)] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl"
        >
            {EDGES.map(({ x, y, className }) => {
                // the corner does both directions, so it alone is reached by keyboard
                const corner = x === 1 && y === 1;
                return (
                    <div
                        key={className}
                        role={corner ? 'button' : undefined}
                        tabIndex={corner ? 0 : undefined}
                        aria-label={corner ? t('resize') : undefined}
                        onKeyDown={corner ? resizeByKey : undefined}
                        onPointerDown={startDrag}
                        onPointerMove={(event) => moveDrag(event, x, y)}
                        onPointerUp={endDrag}
                        onPointerCancel={endDrag}
                        className={cn('absolute z-10 touch-none', className)}
                    />
                );
            })}
            <header className="flex shrink-0 items-center gap-1 bg-muted py-1.5 pl-4 pr-2">
                <h2 className="mr-auto font-semibold">{t('title')}</h2>
                <Button variant="ghost" size="icon" onClick={save} disabled={saving} aria-label={t('save')}>
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                </Button>
                <Button variant="ghost" size="icon" onClick={nextPreset} aria-label={t('size')}>
                    <Scaling className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setIsPipMode(false)}>
                    <Minimize2 className="mr-1 size-4" />
                    {t('dock')}
                </Button>
            </header>
            <div className="min-h-0 flex-1 [&_.tiptap]:!min-h-40 [&_.tiptap]:!border-0 [&_.tiptap]:!p-4">
                <RichTextEditor content={content} onContentChange={setContent} />
            </div>
        </section>
    );
}
