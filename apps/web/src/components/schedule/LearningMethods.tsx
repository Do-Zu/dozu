'use client';

import { cn } from '@/lib/utils';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { STUDY_METHODS } from './studyMethods';

type Props = {
    selected: string[];
    onChange: (methods: string[]) => void;
};

export default function LearningMethods({ selected, onChange }: Props) {
    const t = useTranslations('schedule.setup.methods');

    return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {STUDY_METHODS.map(({ value, key }) => {
                const on = selected.includes(value);
                return (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                            onChange(on ? selected.filter((method) => method !== value) : [...selected, value])
                        }
                        className={cn(
                            'flex min-h-11 items-center gap-2 rounded-xl border px-3 text-left text-sm-compact font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            on ? 'border-brand-hover bg-brand/10' : 'border-border-strong hover:bg-muted',
                        )}
                    >
                        <span
                            aria-hidden
                            className={cn(
                                'flex size-4 shrink-0 items-center justify-center rounded border',
                                on
                                    ? 'border-brand-hover bg-brand-hover text-brand-foreground'
                                    : 'border-muted-foreground',
                            )}
                        >
                            {on && <Check className="size-3" />}
                        </span>
                        {t(key)}
                    </button>
                );
            })}
        </div>
    );
}
