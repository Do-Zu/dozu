'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import noteReferenceUtils from '../../utils/note-reference.utils';

/** The noted moments of the lesson, the one being played marked. */
export default function NoteMoments({ content }: { content: string }) {
    const t = useTranslations('topic.workspace.note');
    const { seekTo, getCurrentPosition } = useTopicWorkspace();
    const moments = useMemo(() => noteReferenceUtils.getMoments(content), [content]);
    const [now, setNow] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => setNow(getCurrentPosition() ?? 0), 1000);
        return () => clearInterval(timer);
    }, [getCurrentPosition]);

    // the latest moment already reached, wherever in the note it is written
    const reached = Math.max(-1, ...moments.map((m) => m.timestamp).filter((at) => at <= now));

    return (
        <nav className="sticky top-0 hidden w-56 shrink-0 flex-col gap-1 self-start lg:flex">
            <p className="px-2 font-semibold">{t('moments', { count: moments.length })}</p>
            {moments.map((moment, index) => (
                <button
                    key={`${moment.timestamp}-${index}`}
                    type="button"
                    onClick={() => seekTo(moment.timestamp)}
                    aria-current={moment.timestamp === reached ? 'true' : undefined}
                    className={cn(
                        'min-h-11 rounded-lg px-2 py-2 text-left hover:bg-accent',
                        moment.timestamp === reached && 'bg-accent',
                    )}
                >
                    <span className="block font-semibold">{noteReferenceUtils.formatPosition(moment.timestamp)}</span>
                    <span className="block truncate text-sm text-muted-foreground">{moment.text}</span>
                </button>
            ))}
        </nav>
    );
}
