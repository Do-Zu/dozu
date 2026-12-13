'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
    API_KEY_PRESETS,
    LOCAL_PRESETS,
    SIGN_IN_PRESETS,
    type ProviderPreset,
} from '@/constants/providerPresets';
import { useSignInKinds } from '@/hooks/ai/useSignInKinds';

interface ProviderPresetPickerProps {
    onChoose: (preset: ProviderPreset) => void;
    /** True when the OS cannot encrypt secrets: providers that need a key or a sign-in cannot be added. */
    isApiKeyDisabled?: boolean;
}

/** The Providers a Learner can connect, grouped by how they connect. */
const ProviderPresetPicker = ({ onChoose, isApiKeyDisabled = false }: ProviderPresetPickerProps) => {
    const t = useTranslations('providers');
    const signInKinds = useSignInKinds();
    const signInPresets = SIGN_IN_PRESETS.filter((preset) => signInKinds.includes(preset.kind));

    const renderGroup = (title: string, presets: readonly ProviderPreset[], isDisabled: boolean) => (
        <section className="space-y-2">
            <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
            <div className="flex flex-wrap gap-2">
                {presets.map((preset) => (
                    <Button
                        key={preset.id}
                        type="button"
                        variant="outline"
                        disabled={isDisabled}
                        onClick={() => onChoose(preset)}
                    >
                        {preset.displayName}
                    </Button>
                ))}
            </div>
        </section>
    );

    return (
        <div className="space-y-4">
            {signInPresets.length > 0 &&
                renderGroup(t('empty.signInGroup'), signInPresets, isApiKeyDisabled)}
            {renderGroup(t('empty.apiKeyGroup'), API_KEY_PRESETS, isApiKeyDisabled)}
            {renderGroup(t('empty.localGroup'), LOCAL_PRESETS, false)}
        </div>
    );
};

export default ProviderPresetPicker;
