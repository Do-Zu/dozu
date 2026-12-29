'use client';

import { Mic, Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import Spinner from '@/components/ui/spinner';
import { clock, MAX_RECORD_SECONDS } from '@/lib/voice/audio.utils';
import { LEVEL_BARS } from '@/lib/voice/voiceInput.store';
import { cn } from '@/lib/utils';
import type { VoiceInput, VoiceModel } from './useVoice';

/** The microphone beside a box. The first press asks about the model; once it is here, each press records. */
export function MicButton({
    model,
    input,
    label,
    disabled,
}: {
    model: VoiceModel;
    input: VoiceInput;
    label: string;
    disabled?: boolean;
}) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 rounded-full"
            aria-label={label}
            title={label}
            disabled={disabled || model.state.busy || input.state.phase !== 'idle'}
            onClick={() => {
                input.store.clearNotice();
                void model.store.open().then((ready) => (ready ? input.store.start() : undefined));
            }}
        >
            <Mic aria-hidden />
        </Button>
    );
}

/** What takes the box's place while the Learner speaks and while the speech is turned into text. */
export function RecordingStrip({ input, className }: { input: VoiceInput; className?: string }) {
    const t = useTranslations('voiceInput');
    const { phase, seconds, levels, quiet } = input.state;

    return (
        <div className="flex flex-col gap-1">
            <div
                className={cn(
                    'flex items-center gap-3 border-2 border-dashed border-brand bg-background pl-4 pr-2',
                    className,
                )}
            >
                {phase === 'transcribing' ? (
                    <>
                        <Spinner aria-hidden className="size-4" />
                        <p role="status" className="min-w-0 flex-1 text-sm">
                            {t('transcribing')}
                        </p>
                        <Button type="button" variant="ghost" className="h-10 px-4" onClick={() => input.store.cancel()}>
                            {t('cancel')}
                        </Button>
                    </>
                ) : (
                    <>
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-destructive" />
                        <span role="status" className="text-sm font-semibold">
                            {t('listening')}
                        </span>
                        <span className="text-sm-compact tabular-nums text-muted-foreground">
                            {t('time', { now: clock(seconds), max: clock(MAX_RECORD_SECONDS) })}
                        </span>
                        <span aria-hidden className="flex min-w-0 flex-1 items-center gap-[3px] overflow-hidden">
                            {Array.from({ length: LEVEL_BARS }, (_, i) => (
                                <span
                                    key={i}
                                    className="w-[3px] shrink-0 rounded-sm bg-brand"
                                    // speech sits well under 1: the square root makes quiet talk visible
                                    style={{ height: `${4 + Math.min(1, Math.sqrt(levels[i] ?? 0) * 2) * 26}px` }}
                                />
                            ))}
                        </span>
                        <Button
                            type="button"
                            className="h-10 shrink-0 gap-2 px-5"
                            disabled={phase !== 'listening'}
                            autoFocus
                            onClick={() => void input.store.stop()}
                        >
                            <Square aria-hidden className="size-3.5 fill-current" />
                            {t('stop')}
                        </Button>
                    </>
                )}
            </div>
            {quiet && (
                <p role="alert" className="text-xs text-warning-soft-foreground">
                    {t('quiet')}
                </p>
            )}
        </div>
    );
}

/** What there is to say under the box once a recording is over. */
export function VoiceNoticeLine({
    model,
    input,
    target,
}: {
    model: VoiceModel;
    input: VoiceInput;
    target: 'answer' | 'question';
}) {
    const t = useTranslations('voiceInput');
    const notice = input.state.notice;
    if (model.state.unreachable && !model.state.dialog) {
        return (
            <p role="alert" className="text-sm-compact text-muted-foreground">
                {t('unreachable')}
            </p>
        );
    }
    if (!notice) return null;
    const text =
        notice === 'written'
            ? t(`written.${target}`)
            : notice === 'denied'
              ? t(`denied.${target}`)
              : notice === 'no_microphone'
                ? t('noMicrophone')
                : t(notice);

    return (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm-compact text-muted-foreground">
            <p className="min-w-0 flex-1">{text}</p>
            {(notice === 'denied' || notice === 'no_microphone') && (
                <Button type="button" variant="outline" size="sm" onClick={() => void input.store.start()}>
                    {t('tryAgain')}
                </Button>
            )}
        </div>
    );
}
