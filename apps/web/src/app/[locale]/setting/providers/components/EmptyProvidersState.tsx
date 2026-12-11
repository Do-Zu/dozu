'use client';

import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ProviderPreset } from '@/constants/providerPresets';
import ProviderPresetPicker from './ProviderPresetPicker';

interface EmptyProvidersStateProps {
    onChoosePreset: (preset: ProviderPreset) => void;
    isApiKeyDisabled: boolean;
}

/** Shown when the Learner has no Provider Connection yet. */
const EmptyProvidersState = ({ onChoosePreset, isApiKeyDisabled }: EmptyProvidersStateProps) => {
    const t = useTranslations('providers');

    return (
        <Card>
            <CardHeader>
                <CardTitle>{t('empty.title')}</CardTitle>
                <CardDescription>{t('empty.description')}</CardDescription>
            </CardHeader>
            <CardContent>
                <ProviderPresetPicker onChoose={onChoosePreset} isApiKeyDisabled={isApiKeyDisabled} />
            </CardContent>
        </Card>
    );
};

export default EmptyProvidersState;
