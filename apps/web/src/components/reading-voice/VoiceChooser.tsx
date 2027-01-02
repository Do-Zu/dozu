'use client';

import { Play, Square } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { voiceChoice } from '@/lib/reading-voice/choice';
import { VOICE_IDS, type SpeechLanguage } from '@/lib/reading-voice/reading.types';
import { useChosenVoice, useSamples } from './useReadingModel';

/** The four voices, each with Listen. The choice is kept on this computer and changes at once for the screens that show it. */
export default function VoiceChooser({ variant, labelledBy, label }: { variant: 'list' | 'grid'; labelledBy?: string; label?: string }) {
    const t = useTranslations('readingVoice.voices');
    const language: SpeechLanguage = useLocale() === 'vi' ? 'vi' : 'en';
    const chosen = useChosenVoice();
    const { player, state } = useSamples();
    // the sample is said in the language of the screen
    return (
        <div role="radiogroup" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label} className={cn(variant === 'grid' ? 'grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2' : 'flex flex-col')}>
            {VOICE_IDS.map((id) => {
                const name = t(id);
                const playing = state.voice === id;
                const on = chosen === id;
                return (
                    <div
                        key={id}
                        className={cn(
                            'flex items-center justify-between gap-3',
                            variant === 'grid' ? cn('rounded-xl border py-1.5 pl-3 pr-2', on ? 'border-foreground' : 'border-border') : 'border-t py-1.5',
                        )}
                    >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <input
                                type="radio"
                                name="reading-voice"
                                id={`reading-voice-${id}`}
                                checked={on}
                                onChange={() => voiceChoice.set(id)}
                                className="size-[18px] shrink-0 accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                            />
                            <label htmlFor={`reading-voice-${id}`} className="flex-1 text-sm font-medium leading-10">
                                {name}
                            </label>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            aria-label={playing ? t('stopName', { name }) : t('listenTo', { name })}
                            className="h-10 min-w-32 gap-2 px-4"
                            onClick={() => void player.listen(id, language)}
                        >
                            {playing ? <Square aria-hidden fill="currentColor" /> : <Play aria-hidden />}
                            {playing ? t('stop') : t('listen')}
                        </Button>
                    </div>
                );
            })}
            {state.failed && (
                <p role="alert" className="text-sm text-destructive-text">
                    {t('failed')}
                </p>
            )}
        </div>
    );
}
