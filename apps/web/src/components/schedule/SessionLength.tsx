'use client';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

const PRESETS = [30, 45, 60, 120];
const MIN_MINUTES = 5;
const MAX_MINUTES = 480;
const TYPING_PAUSE_MS = 700;

type Props = {
    value: number;
    onChange: (minutes: number) => void;
    /** True while a typed value is waiting to be saved. */
    onTypingChange: (typing: boolean) => void;
};

export default function SessionLength({ value, onChange, onTypingChange }: Props) {
    const t = useTranslations('schedule.setup.session');
    const [custom, setCustom] = useState(() => (PRESETS.includes(value) ? '' : String(value)));
    const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; minutes: number } | null>(null);

    const isValid = (minutes: number) =>
        Number.isInteger(minutes) && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES;

    const drop = () => {
        if (waiting.current) clearTimeout(waiting.current.timer);
        waiting.current = null;
        onTypingChange(false);
    };

    const flush = () => {
        const pending = waiting.current;
        if (!pending) return;
        drop();
        onChange(pending.minutes);
    };

    // Leaving the page must not lose a value that is still waiting.
    const flushRef = useRef(flush);
    flushRef.current = flush;
    useEffect(() => () => flushRef.current(), []);

    const type = (text: string) => {
        setCustom(text);
        drop();
        const minutes = Number(text);
        if (!isValid(minutes)) return;
        onTypingChange(true);
        waiting.current = { minutes, timer: setTimeout(() => flushRef.current(), TYPING_PAUSE_MS) };
    };

    const label = (minutes: number) =>
        minutes < 60 ? t('minutes', { count: minutes }) : t('hours', { count: minutes / 60 });

    const invalid = custom !== '' && !isValid(Number(custom));

    return (
        <>
            <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((minutes) => {
                    const on = custom === '' && value === minutes;
                    return (
                        <button
                            key={minutes}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                                drop();
                                setCustom('');
                                onChange(minutes);
                            }}
                            className={cn(
                                'h-9 rounded-3xl border px-2.5 text-sm-compact font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                on
                                    ? 'border-brand-hover bg-brand-hover text-brand-foreground'
                                    : 'border-border-strong bg-background hover:bg-muted',
                            )}
                        >
                            {label(minutes)}
                        </button>
                    );
                })}
            </div>
            <label className="flex items-center gap-2 text-sm-compact text-muted-foreground">
                {t('custom')}
                <Input
                    type="number"
                    min={MIN_MINUTES}
                    max={MAX_MINUTES}
                    placeholder="90"
                    value={custom}
                    aria-invalid={invalid}
                    onChange={(event) => type(event.target.value)}
                    onBlur={flush}
                    onKeyDown={(event) => event.key === 'Enter' && flush()}
                    className="h-9 w-24 text-foreground"
                />
                {t('unit')}
            </label>
            {invalid && <p className="text-sm-compact text-destructive">{t('range')}</p>}
        </>
    );
}
