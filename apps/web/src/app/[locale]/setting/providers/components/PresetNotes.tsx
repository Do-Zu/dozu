'use client';

import { useTranslations } from 'next-intl';
import { TriangleAlert } from 'lucide-react';
import type { ProviderPreset } from '@/constants/providerPresets';

/** What the Learner should know about a Provider before connecting it: where to start, and any warning. */
const PresetNotes = ({ preset }: { preset: ProviderPreset }) => {
    const t = useTranslations('providers');

    return (
        <>
            <p className="text-sm-compact text-muted-foreground">{t(preset.docsHintKey)}</p>
            {preset.warningKey && (
                <p className="flex items-start gap-2.5 rounded-2xl bg-warning-soft p-3 text-sm-compact text-warning-soft-foreground">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{t(preset.warningKey)}</span>
                </p>
            )}
        </>
    );
};

export default PresetNotes;
