'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ProviderPreset } from '@/constants/providerPresets';
import { useSignInKinds } from '@/hooks/ai/useSignInKinds';
import { getPresetGroups } from '@/utils/ai/presetGroups';

interface EmptyProvidersStateProps {
    onChoosePreset: (preset: ProviderPreset) => void;
    /** True when the OS cannot encrypt secrets: providers that need a key or a sign-in cannot be added. */
    isApiKeyDisabled: boolean;
}

/** Shown when the Learner has no Provider Connection yet: every Provider, one press from its form. */
const EmptyProvidersState = ({ onChoosePreset, isApiKeyDisabled }: EmptyProvidersStateProps) => {
    const t = useTranslations('providers');
    const groups = getPresetGroups(useSignInKinds(), !isApiKeyDisabled);

    return (
        <div className="flex flex-col gap-4 rounded-2xl border p-4 md:p-6">
            <div className="space-y-1">
                <h3 className="text-lg font-semibold">{t('empty.title')}</h3>
                <p className="text-muted-foreground">{t('empty.description')}</p>
            </div>
            {groups.map((group) => (
                <section key={group.id} className="space-y-2">
                    <h4 className="font-medium text-muted-foreground">{t(group.titleKey)}</h4>
                    <div className="flex flex-wrap gap-2">
                        {group.presets.map((preset) => (
                            <Button
                                key={preset.id}
                                type="button"
                                variant="outline"
                                disabled={group.isDisabled}
                                onClick={() => onChoosePreset(preset)}
                            >
                                {preset.displayName}
                            </Button>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
};

export default EmptyProvidersState;
