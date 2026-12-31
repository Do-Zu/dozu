'use client';

import { useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Whiteboard } from '@/components/whiteboard/Whiteboard';
import { createBoardStore, type BoardStore } from '@/components/whiteboard/boardStore';
import { getBoardFacts } from '@/components/whiteboard/facts';
import { layoutBoard, partRects } from '@/components/whiteboard/layout';
import PlayerSample from './PlayerSample';
import { SAMPLES, type Sample } from './samples';

type Mode = 'player' | 'board';

/**
 * A developer page for the whiteboard, with a choice between what each step built: the explaining player (step 5 of
 * docs/whiteboard-guided-session.md) and the board samples of step 2 (docs/lesson-whiteboard.md). Nothing links to it.
 */
export default function WhiteboardSample() {
    const [mode, setMode] = useState<Mode>('player');
    return (
        <div className="flex h-[calc(100svh-1rem)] min-h-[560px] flex-col gap-2 p-4">
            <div role="group" aria-label="What to show" className="flex gap-2">
                <Button type="button" size="sm" variant={mode === 'player' ? 'default' : 'outline'} aria-pressed={mode === 'player'} onClick={() => setMode('player')}>
                    Explaining player
                </Button>
                <Button type="button" size="sm" variant={mode === 'board' ? 'default' : 'outline'} aria-pressed={mode === 'board'} onClick={() => setMode('board')}>
                    Old board samples
                </Button>
            </div>
            <div className="min-h-0 flex-1">{mode === 'player' ? <PlayerSample /> : <BoardSamples />}</div>
        </div>
    );
}

/**
 * A developer page for step 2 of the whiteboard (docs/lesson-whiteboard.md): a fixed board and the tools, nothing
 * from the AI or the server. The controls under the board are for testing and are not part of the feature.
 */
function BoardSamples() {
    const stores = useRef<Record<string, BoardStore>>({});
    const [sampleId, setSampleId] = useState<Sample['id']>('map-en');
    const [lessonHidden, setLessonHidden] = useState(false);
    const [filled, setFilled] = useState(false);
    const [round, setRound] = useState(0);
    const [asked, setAsked] = useState<string | null>(null);

    const sample = SAMPLES.find((s) => s.id === sampleId)!;
    // one store for each sample, kept while the board component is hidden, resized or rebuilt (F14)
    const store = (stores.current[sampleId] ??= createBoardStore());
    const items = useStore(store, (s) => s.items);
    const moved = useStore(store, (s) => s.moved);
    const facts = useMemo(() => getBoardFacts(items, partRects(layoutBoard(sample.board), moved)), [items, moved, sample]);
    const titleOf = (id: string) => sample.board.parts.find((p) => p.id === id)?.title ?? id;
    const nameOf = (r: (typeof facts.links)[number]['from']) => (r.kind === 'part' ? titleOf(r.id) : `note “${r.text}”`);

    return (
        <div className="flex h-full gap-6">
            {!lessonHidden && (
                <aside className="hidden w-[420px] shrink-0 flex-col gap-2 overflow-auto md:flex" aria-label="Lesson (fixed sample)">
                    {sample.lesson.map((l) => (
                        <div key={l.at} className="rounded-lg bg-info-soft p-3 text-sm text-info-soft-foreground">
                            <div className="text-xs">{l.at}</div>
                            {l.text}
                        </div>
                    ))}
                </aside>
            )}
            <section className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span>{sample.passage}</span>
                    <span className="flex-1" />
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={lessonHidden ? 'Show the lesson' : 'Hide the lesson, more room'}
                        title={lessonHidden ? 'Show the lesson' : 'Hide the lesson, more room'}
                        onClick={() => setLessonHidden((v) => !v)}
                    >
                        {lessonHidden ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
                    </Button>
                </div>
                <h1 className="text-lg font-semibold leading-7 text-foreground">{sample.board.question}</h1>
                <div className="min-h-0 flex-1">
                    <Whiteboard
                        key={`${sampleId}-${round}`}
                        board={sample.board}
                        store={store}
                        filledWith={filled ? sample.answer : undefined}
                        onAskAboutPart={(id) => setAsked(titleOf(id))}
                    />
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm" aria-label="Developer controls">
                    {SAMPLES.map((s) => (
                        <Button key={s.id} type="button" size="sm" variant={s.id === sampleId ? 'default' : 'outline'} onClick={() => { setSampleId(s.id); setFilled(false); setAsked(null); }}>
                            {s.name}
                        </Button>
                    ))}
                    <Button type="button" size="sm" variant="outline" aria-pressed={filled} onClick={() => setFilled((v) => !v)}>
                        {filled ? 'Empty the box' : 'Fill the box'}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setRound((n) => n + 1)}>
                        Rebuild the board component
                    </Button>
                    <span data-testid="asked" className="text-muted-foreground">
                        Ask about this: {asked ?? 'not called'}
                    </span>
                </div>
                <p data-testid="facts" className="text-xs text-muted-foreground">
                    Facts for the tutor (not sent): circled {facts.circled.length ? facts.circled.map(titleOf).join(', ') : 'none'}; links{' '}
                    {facts.links.length ? facts.links.map((l) => `${nameOf(l.from)} → ${nameOf(l.to)}`).join('; ') : 'none'}. Items {items.length} of 200.
                </p>
            </section>
        </div>
    );
}
