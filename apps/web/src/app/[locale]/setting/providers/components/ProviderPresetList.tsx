'use client';

import { useEffect, useId, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { ProviderPreset } from '@/constants/providerPresets';
import { cn } from '@/lib/utils';
import type { PresetGroup } from '@/utils/ai/presetGroups';
import ProviderMonogram from './ProviderMonogram';

interface ProviderPresetListProps {
    groups: PresetGroup[];
    selectedId: string;
    /** True while a connection is being saved: choosing another row would lose sight of the outcome. */
    isLocked: boolean;
    onChoose: (preset: ProviderPreset) => void;
    className?: string;
}

/** The Providers of the add dialog, one row each, under how they connect. */
const ProviderPresetList = ({ groups, selectedId, isLocked, onChoose, className }: ProviderPresetListProps) => {
    const t = useTranslations('providers');
    const id = useId();
    const listRef = useRef<HTMLDivElement>(null);

    // The list is short on a narrow window: the Provider the dialog opens on may be below what shows.
    useEffect(() => {
        listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    }, []);

    return (
        <div ref={listRef} className={cn('flex flex-col gap-3.5', className)}>
            {groups.map((group) => (
                <div key={group.id} role="group" aria-labelledby={`${id}-${group.id}`}>
                    <p id={`${id}-${group.id}`} className="px-2 pb-1 text-xs font-semibold text-muted-foreground">
                        {t(group.titleKey)}
                    </p>
                    {group.presets.map((preset) => {
                        const isSelected = preset.id === selectedId;
                        return (
                            <button
                                key={preset.id}
                                type="button"
                                aria-pressed={isSelected}
                                disabled={group.isDisabled || isLocked}
                                onClick={() => onChoose(preset)}
                                className={cn(
                                    'flex h-9 w-full items-center gap-2.5 rounded-xl px-2 text-left text-[13px] outline-none ring-inset ring-ring hover:bg-muted focus-visible:ring-2 disabled:opacity-50 disabled:hover:bg-transparent',
                                    isSelected && 'bg-muted font-semibold',
                                )}
                            >
                                <ProviderMonogram
                                    kind={preset.kind}
                                    className={cn('size-6 rounded-[8px] text-[11px]', isSelected && 'bg-background')}
                                />
                                <span className="truncate">{preset.displayName}</span>
                            </button>
                        );
                    })}
                </div>
            ))}
        </div>
    );
};

export default ProviderPresetList;
