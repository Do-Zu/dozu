'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { findPreset } from '@/constants/providerPresets';
import { toast } from '@/hooks/use-toast';
import type { ConnectionModelsState, ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView, ProviderModel } from '@/types/ai/providerConnection';

interface ModelPickerProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
}

/** Lists the models a connection offers. Choosing one makes this connection the Learner's default. */
const ModelPicker = ({ connection, modelsState, onSelectModel }: ModelPickerProps) => {
    const t = useTranslations('providers');
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    const models: ProviderModel[] = modelsState?.models ?? [];
    // Keep the saved choice visible even when the Provider no longer lists it.
    const selectedModel = connection.selectedModel;
    const options =
        selectedModel && !models.some((model) => model.id === selectedModel)
            ? [{ id: selectedModel }, ...models]
            : models;
    const isLocalRunner = findPreset(connection.kind)?.authMode === 'local';
    const isUnavailable = connection.status === 'secret_missing';

    const handleChange = async (modelId: string) => {
        setIsSaving(true);
        setSaveError(null);
        const result = await onSelectModel(connection.id, modelId);
        setIsSaving(false);

        if (result.ok) {
            toast({ description: t('modelPicker.saved', { model: modelId }) });
        } else {
            setSaveError(t('modelPicker.saveFailed', { message: result.error.message }));
        }
    };

    if (options.length === 0) {
        return (
            <p className="text-sm text-muted-foreground">
                {modelsState?.error
                    ? t('modelPicker.listError', { message: modelsState.error })
                    : isLocalRunner
                      ? t('modelPicker.noModelsLocal')
                      : t('modelPicker.noModels')}
            </p>
        );
    }

    const pickerId = `model-picker-${connection.id}`;

    return (
        <div className="space-y-2">
            <Label htmlFor={pickerId}>{t('modelPicker.label')}</Label>
            <Select
                value={selectedModel ?? ''}
                onValueChange={(modelId) => void handleChange(modelId)}
                disabled={isSaving || isUnavailable}
            >
                <SelectTrigger id={pickerId} className="w-full max-w-sm">
                    <SelectValue placeholder={t('modelPicker.placeholder')} />
                </SelectTrigger>
                <SelectContent>
                    {options.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                            {model.label ?? model.id}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            {!selectedModel && !isUnavailable && (
                <p className="text-sm text-amber-700">{t('modelPicker.prompt')}</p>
            )}
            {modelsState?.error && (
                <p className="text-sm text-muted-foreground">
                    {t('modelPicker.listError', { message: modelsState.error })}
                </p>
            )}
            {saveError && (
                <p role="alert" className="text-sm text-destructive">
                    {saveError}
                </p>
            )}
        </div>
    );
};

export default ModelPicker;
