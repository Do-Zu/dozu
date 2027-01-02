'use client';

import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useCallback, useReducer, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { Button } from '@/components/ui/button';
import { createBoardStore, type BoardStore } from '@/components/whiteboard/boardStore';
import type { Phase } from '@/components/whiteboard-player/engine';
import Player from '@/components/whiteboard-player/Player';
import { IMMUNE_SAMPLES } from '@/components/whiteboard-player/samples/immune';
import { cn } from '@/lib/utils';
import { lessonColumn, START } from '@/components/whiteboard-player/lessonColumn';

/**
 * A developer page for step 5 of the guided session (docs/whiteboard-guided-session.md): the explaining player on one
 * fixed, checked session, told in the language of the page. No AI, no server. The lesson column is the lesson the
 * session was written from; the line the sentence being told comes from is lit (none for what the AI adds, none for the whole picture).
 */
export default function PlayerSample() {
    const lang = useLocale() === 'vi' ? 'vi' : 'en';
    const other = lang === 'vi' ? 'en' : 'vi';
    const sample = IMMUNE_SAMPLES[lang];
    const stores = useRef<Record<string, BoardStore>>({});
    const store = (stores.current[lang] ??= createBoardStore());
    const [lit, setLit] = useState('');
    const [column, dispatch] = useReducer(lessonColumn, START);
    const lessonHidden = column.hidden;
    const onPhase = useCallback((phase: Phase) => dispatch({ type: 'phase', phase }), []);
    // a line is lit only while a sentence from it is told, or when it was the last one told at the end of a step
    const onLit = useCallback((at: string) => setLit(at), []);

    return (
        <div className="flex h-full min-h-0 gap-6">
            <aside className={cn('hidden w-[360px] shrink-0 flex-col gap-2 overflow-auto md:flex', lessonHidden && 'md:hidden')} aria-label={`${sample.lesson.name} (${sample.lesson.passage})`}>
                <div className="text-sm text-muted-foreground">
                    {sample.lesson.name} · {sample.lesson.passage}
                </div>
                {sample.lesson.lines.map((l) => (
                    <div
                        key={l.at}
                        aria-current={lit === l.at ? 'true' : undefined}
                        data-lit={lit === l.at}
                        className={cn('rounded-lg border-2 p-3 text-[16px] leading-6 transition-colors', lit === l.at ? 'border-blue-600 bg-info-soft text-info-soft-foreground dark:border-blue-400' : 'border-transparent bg-muted text-muted-foreground')}
                    >
                        <div className="text-sm">{l.at}</div>
                        {l.text}
                    </div>
                ))}
            </aside>
            <section className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <h1 className="text-lg font-semibold leading-7 text-foreground">{sample.lesson.question}</h1>
                    <Button type="button" variant="ghost" size="icon" className="max-md:hidden" aria-label={lessonHidden ? 'Show the lesson' : 'Hide the lesson, more room'} title={lessonHidden ? 'Show the lesson' : 'Hide the lesson, more room'} onClick={() => dispatch({ type: 'toggle' })}>
                        {lessonHidden ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
                    </Button>
                    <a className="text-sm text-muted-foreground underline underline-offset-2" href={`/${other}/whiteboard-sample`}>
                        {other === 'vi' ? 'Tiếng Việt' : 'English'}
                    </a>
                </div>
                <div className="min-h-0 flex-1">
                    <Player key={lang} session={sample.session} voiceLang={lang} questions={sample.questions} store={store} onLitChange={onLit} onPhaseChange={onPhase} />
                </div>
            </section>
        </div>
    );
}
