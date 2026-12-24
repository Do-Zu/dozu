'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { findPreset } from '@/constants/providerPresets';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type {
    ConnectionModelsState,
    ModelListFailure,
    ProviderActionResult,
} from '@/hooks/ai/useProviderConnections';
import type { ConnectionView, ProviderModel } from '@/types/ai/providerConnection';

interface ModelPickerProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    /** A line under the select, saying what choosing does. */
    help?: string;
    className?: string;
    triggerClassName?: string;
    /** For a place that already says the models could not be listed. */
    hideListError?: boolean;
    /** Set when no list could be asked for: said here, with a way to try again. */
    listFailure?: ModelListFailure;
}

/** Lists the models a connection offers. Choosing one makes this connection the Learner's default. */
const ModelPicker = ({
    connection,
    modelsState,
    onSelectModel,
    help,
    className,
    triggerClassName,
    hideListError = false,
    listFailure,
}: ModelPickerProps) => {
    const t = useTranslations('providers');
    // The card and the Manage panel can show a picker for the same connection at once.
    const pickerId = useId();
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [isRetrying, setIsRetrying] = useState<boolean>(false);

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
        if (isSaving) return;
        setIsSaving(true);
        setSaveError(null);
        const result = await onSelectModel(connection.id, modelId);
        setIsSaving(false);

        if (result.ok) {
            toast({ description: t('modelPicker.saved', { model: modelId }), className: 'rounded-2xl' });
        } else {
            setSaveError(t('modelPicker.saveFailed', { message: result.error.message }));
        }
    };

    const handleRetry = async (retry: ModelListFailure['onRetry']) => {
        if (isRetrying) return;
        setIsRetrying(true);
        await retry();
        setIsRetrying(false);
    };

    const failureNote = !modelsState && listFailure && (
        <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive-soft-foreground">
                {t('modelPicker.listError', { message: listFailure.message })}
            </p>
            <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-3xl aria-disabled:opacity-50"
                aria-disabled={isRetrying}
                onClick={() => void handleRetry(listFailure.onRetry)}
            >
                {t('retry')}
            </Button>
        </div>
    );

    if (options.length === 0) {
        // Without an answer from the model list there is nothing true to say about what it offers.
        if (!modelsState) {
            if (!failureNote) return null;
            return (
                <div className={cn('space-y-1.5', className)}>
                    <p className="text-sm font-medium">{t('modelPicker.label')}</p>
                    {failureNote}
                </div>
            );
        }
        return (
            <div className={cn('space-y-1.5', className)}>
                <p className="text-sm font-medium">{t('modelPicker.label')}</p>
                <p className="text-sm text-muted-foreground">
                    {modelsState.error
                        ? t('modelPicker.listError', { message: modelsState.error })
                        : isLocalRunner
                          ? t('modelPicker.noModelsLocal')
                          : t('modelPicker.noModels')}
                </p>
            </div>
        );
    }

    return (
        <div className={cn('space-y-1.5', className)}>
            <Label htmlFor={pickerId}>{t('modelPicker.label')}</Label>
            <Select
                value={selectedModel ?? ''}
                onValueChange={(modelId) => void handleChange(modelId)}
                disabled={isUnavailable}
            >
                {/* Busy, not disabled, while it saves: disabling would drop the keyboard focus on the page. */}
                <SelectTrigger
                    id={pickerId}
                    aria-busy={isSaving}
                    className={cn('w-full rounded-2xl aria-busy:opacity-50', triggerClassName)}
                >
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
            {help && <p className="text-xs text-muted-foreground">{help}</p>}
            {!selectedModel && !isUnavailable && (
                <p className="text-sm text-warning-soft-foreground">{t('modelPicker.prompt')}</p>
            )}
            {!hideListError && modelsState?.error && (
                <p className="text-sm text-muted-foreground">
                    {t('modelPicker.listError', { message: modelsState.error })}
                </p>
            )}
            {failureNote}
            {saveError && (
                <p role="alert" className="text-sm text-destructive-soft-foreground">
                    {saveError}
                </p>
            )}
        </div>
    );
};

export default ModelPicker;
