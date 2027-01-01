import React, { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, ChevronDown, ChevronUp, Copy, LocateFixed, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ITranscriptSegment } from '../../../../types';
import transcriptUtils from '../../../../utils/transcript.utils';
import { useTopicWorkspace } from '../../../../context/TopicWorkspaceContext';
import useFollowTranscript from '../../../../hooks/media/useFollowTranscript';

interface Props {
    transcript: ITranscriptSegment[];
    onSegmentClick: (seconds: number) => void;
    /** The lines a board is about, first and last included. They are marked, and the list scrolls to them once. */
    marked?: { first: number; last: number } | null;
}

function highlight(text: string, matches: [number, number][], activeIndex: number) {
    const parts: React.ReactNode[] = [];
    let end = 0;
    matches.forEach(([from, to], index) => {
        const active = index === activeIndex;
        parts.push(
            text.slice(end, from),
            <mark
                key={from}
                data-active={active || undefined}
                className={cn('rounded-sm', active ? 'bg-warning text-warning-foreground' : 'bg-warning/30 text-inherit')}
            >
                {text.slice(from, to)}
            </mark>,
        );
        end = to;
    });
    parts.push(text.slice(end));
    return parts;
}

/** The ref is on the scrolling list of segments. */
const TranscriptViewer = forwardRef<HTMLDivElement, Props>(({ transcript, onSegmentClick, marked }, ref) => {
    const t = useTranslations('transcript');
    const tBoard = useTranslations('lessonBoard');
    const rootRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const [query, setQuery] = useState('');
    const [step, setStep] = useState(0);
    const [copied, setCopied] = useState(false);

    const valid = transcriptUtils.validateTranscript(transcript);
    const matches = useMemo(
        () => (valid ? transcript.map((segment) => transcriptUtils.findMatches(segment.text, query)) : []),
        [valid, transcript, query],
    );
    const total = matches.reduce((sum, found) => sum + found.length, 0);
    // `step` counts presses of next and previous, so it wraps around in both directions.
    const current = total ? ((step % total) + total) % total : 0;

    useImperativeHandle(ref, () => listRef.current as HTMLDivElement);
    const { getCurrentPosition, selectingContentText } = useTopicWorkspace();
    const follow = useFollowTranscript({
        panelRef: listRef,
        transcript,
        getCurrentTime: getCurrentPosition,
        isMenuOpen: !!selectingContentText,
    });
    const { stopAutoScroll } = follow;

    // Scrolls the list alone: scrollIntoView would also move the panels around it.
    useEffect(() => {
        const mark = rootRef.current?.querySelector('mark[data-active]');
        const list = mark?.closest('[data-transcript-list]');
        if (!mark || !list) return;
        // following playback would pull the Learner away from the match they went to
        stopAutoScroll();
        const markBox = mark.getBoundingClientRect();
        const listBox = list.getBoundingClientRect();
        if (markBox.top >= listBox.top && markBox.bottom <= listBox.bottom) return;
        list.scrollTop += markBox.top - listBox.top - list.clientHeight / 2;
    }, [query, step, stopAutoScroll]);

    // A board opened on a passage: the list shows the passage once, and the follower does not pull it away.
    const markedFirst = marked?.first ?? null;
    useEffect(() => {
        if (markedFirst === null) return;
        const row = rootRef.current?.querySelector<HTMLElement>(`[data-line="${markedFirst}"]`);
        const list = row?.closest<HTMLElement>('[data-transcript-list]');
        if (!row || !list) return;
        stopAutoScroll();
        const rowBox = row.getBoundingClientRect();
        const listBox = list.getBoundingClientRect();
        if (rowBox.top >= listBox.top && rowBox.top <= listBox.bottom - 40) return;
        list.scrollTop += rowBox.top - listBox.top - 16;
    }, [markedFirst, stopAutoScroll]);

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 1500);
        return () => clearTimeout(timer);
    }, [copied]);

    if (!valid) return <div className="p-8">{t('invalid')}</div>;

    function search(value: string) {
        setQuery(value);
        setStep(0);
    }

    function move(by: number) {
        // every press moves `step`, so that with a single match it still goes back to it
        setStep((previous) => previous + by);
    }

    function onSearchKeyDown(event: React.KeyboardEvent) {
        // Enter also confirms what an input method is composing.
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            move(event.shiftKey ? -1 : 1);
        } else if (event.key === 'Escape') {
            search('');
        }
    }

    function onPanelKeyDown(event: React.KeyboardEvent) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
            event.preventDefault();
            inputRef.current?.select();
        }
    }

    function onRowKeyDown(event: React.KeyboardEvent, seconds: number) {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSegmentClick(seconds);
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(transcriptUtils.formatForCopy(transcript));
            setCopied(true);
        } catch (error) {
            console.error('Failed to copy the transcript:', error);
            toast.error(t('copyFailed'));
        }
    }

    let matchesBefore = 0;

    return (
        <div className="mt-2 flex h-full min-h-0 flex-col" ref={rootRef} onKeyDown={onPanelKeyDown}>
            <div className="flex items-center gap-1 border-b py-1 pl-3 pr-1">
                <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <input
                    ref={inputRef}
                    value={query}
                    onChange={(event) => search(event.target.value)}
                    onKeyDown={onSearchKeyDown}
                    placeholder={t('search')}
                    aria-label={t('search')}
                    className="h-8 min-w-0 grow bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
                />
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground" role="status">
                    {query.trim() ? `${total ? current + 1 : 0}/${total}` : ''}
                </span>
                <Button
                    variant="ghost"
                    size="icon-sm"
                    className="rounded-md"
                    onClick={() => move(-1)}
                    disabled={!total}
                    aria-label={t('previousMatch')}
                    title={t('previousMatch')}
                >
                    <ChevronUp />
                </Button>
                <Button
                    variant="ghost"
                    size="icon-sm"
                    className="rounded-md"
                    onClick={() => move(1)}
                    disabled={!total}
                    aria-label={t('nextMatch')}
                    title={t('nextMatch')}
                >
                    <ChevronDown />
                </Button>
                <Button
                    variant={follow.autoScroll ? 'secondary' : 'ghost'}
                    size="icon-sm"
                    className="rounded-md"
                    onClick={follow.toggleAutoScroll}
                    aria-pressed={follow.autoScroll}
                    aria-label={t('autoScroll')}
                    title={t('autoScroll')}
                >
                    <LocateFixed />
                </Button>
                <Button
                    variant="ghost"
                    size="icon-sm"
                    className="rounded-md"
                    onClick={copy}
                    aria-label={copied ? t('copied') : t('copy')}
                    title={copied ? t('copied') : t('copy')}
                >
                    {copied ? <Check /> : <Copy />}
                </Button>
            </div>

            {/* `relative` keeps the absolutely placed `sr-only` labels inside the list; without it they stretch the whole page */}
            <div className="relative min-h-0 flex-1 overflow-y-auto py-1" ref={listRef} data-transcript-list>
                {transcript.map((segment, index) => {
                    const activeIndex = current - matchesBefore;
                    matchesBefore += matches[index].length;
                    const isMarked = !!marked && index >= marked.first && index <= marked.last;
                    return (
                        <div
                            key={index}
                            data-start-time={segment.startTime}
                            data-line={index}
                            data-board-marked={isMarked || undefined}
                            aria-current={index === follow.currentIndex || undefined}
                            className={cn(
                                'cursor-pointer rounded-lg px-3 py-2.5 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current]:bg-primary/15',
                                // the line the video is on keeps its own colour outside the passage; inside it, the passage's colour wins and a ring shows the line
                                isMarked &&
                                    'bg-info-soft text-info-soft-foreground hover:bg-info-soft aria-[current]:bg-info-soft aria-[current]:ring-1 aria-[current]:ring-inset aria-[current]:ring-info-soft-foreground/40',
                            )}
                            role="button"
                            tabIndex={0}
                            onClick={() => onSegmentClick(segment.startTime)}
                            onKeyDown={(event) => onRowKeyDown(event, segment.startTime)}
                        >
                            <span className="mb-1 block select-none text-xs tabular-nums text-muted-foreground">
                                {transcriptUtils.formatTime(segment.startTime)}
                            </span>
                            {isMarked && index === marked?.first && (
                                <span className="sr-only">
                                    {tBoard('markedInTranscript', {
                                        start: transcriptUtils.formatTime(transcript[marked.first].startTime),
                                        end: transcriptUtils.formatTime(transcript[marked.last].endTime),
                                    })}
                                </span>
                            )}
                            <p className="select-text text-sm leading-relaxed text-foreground">
                                {highlight(segment.text, matches[index], activeIndex)}
                            </p>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});

TranscriptViewer.displayName = 'TranscriptViewer';

export default memo(TranscriptViewer);
