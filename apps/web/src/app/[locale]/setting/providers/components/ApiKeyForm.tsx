'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ProviderPreset } from '@/constants/providerPresets';

interface ApiKeyFormProps {
    preset: ProviderPreset;
    apiKey: string;
    onApiKeyChange: (apiKey: string) => void;
    disabled?: boolean;
}

/** Fields for a hosted Provider: one API key. The key lives in the parent's state until Save and is never stored. */
const ApiKeyForm = ({ preset, apiKey, onApiKeyChange, disabled = false }: ApiKeyFormProps) => {
    const t = useTranslations('providers');
    const apiKeyId = useId();

    return (
        <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t(preset.docsHintKey)}</p>
            {preset.showsFreeTierWarning && (
                <Alert>
                    <TriangleAlert className="size-4" aria-hidden="true" />
                    <AlertDescription>{t('presets.google.freeTierWarning')}</AlertDescription>
                </Alert>
            )}
            <div className="space-y-2">
                <Label htmlFor={apiKeyId}>{t('add.apiKey')}</Label>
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
                <p className="text-xs text-muted-foreground">{t('add.apiKeyPrivacy')}</p>
            </div>
        </div>
    );
};

export default ApiKeyForm;
