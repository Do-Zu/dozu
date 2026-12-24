'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ProviderPreset } from '@/constants/providerPresets';
import PresetNotes from './PresetNotes';

interface LocalAddressFormProps {
    preset: ProviderPreset;
    baseUrl: string;
    apiKey: string;
    onBaseUrlChange: (baseUrl: string) => void;
    onApiKeyChange: (apiKey: string) => void;
    disabled?: boolean;
}

/** Fields for a local model runner: its address (required) and, if the runner wants one, an API key (optional). */
const LocalAddressForm = ({
    preset,
    baseUrl,
    apiKey,
    onBaseUrlChange,
    onApiKeyChange,
    disabled = false,
}: LocalAddressFormProps) => {
    const t = useTranslations('providers');
    const baseUrlId = useId();
    const apiKeyId = useId();

    return (
        <div className="space-y-3.5">
            <PresetNotes preset={preset} />
            <div className="space-y-1.5">
                <Label htmlFor={baseUrlId}>{t('add.baseUrl')}</Label>
                <Input
                    id={baseUrlId}
                    type="url"
                    name="provider-base-url"
                    autoComplete="off"
                    spellCheck={false}
                    value={baseUrl}
                    onChange={(event) => onBaseUrlChange(event.target.value)}
                    placeholder="http://localhost:11434/v1"
                    disabled={disabled}
                />
                <p className="text-xs text-muted-foreground">{t('add.baseUrlHelp')}</p>
            </div>
            <div className="space-y-1.5">
                <Label htmlFor={apiKeyId}>{t('add.optionalApiKey')}</Label>
                <Input
                    id={apiKeyId}
                    type="password"
                    name="provider-api-key"
                    autoComplete="off"
                    spellCheck={false}
                    value={apiKey}
                    onChange={(event) => onApiKeyChange(event.target.value)}
                    placeholder={t('add.apiKeyPlaceholder')}
                    disabled={disabled}
                />
            </div>
        </div>
    );
};

export default LocalAddressForm;
