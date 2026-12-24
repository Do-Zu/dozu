'use client';

import { useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { ConnectionTestResult } from '@/types/ai/providerConnection';

const MAX_LISTED_MODELS = 6;

interface ConnectionTestResultMessageProps {
    result: ConnectionTestResult;
    /** Lists the first few models found. The Manage panel shows only the count. */
    showModels?: boolean;
}

/** Inline result of a connection test: the models found, or the reason the Provider said no. */
const ConnectionTestResultMessage = ({ result, showModels = false }: ConnectionTestResultMessageProps) => {
    const t = useTranslations('providers');

    if (!result.ok) {
        return (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive-soft-foreground">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{t('card.testFailed', { message: result.error.message })}</span>
            </p>
        );
    }

    const listedModels = result.models.slice(0, MAX_LISTED_MODELS);
    const hiddenCount = result.models.length - listedModels.length;

    return (
        <div role="status" className="space-y-1 text-sm text-success-soft-foreground">
            <p className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{t('card.testOk', { count: result.models.length })}</span>
            </p>
            {showModels && listedModels.length > 0 && (
                <div className="pl-6 text-muted-foreground">
                    <p className="font-medium">{t('add.modelsFound')}</p>
                    <ul className="list-disc pl-5">
                        {listedModels.map((model) => (
                            <li key={model.id}>{model.label ?? model.id}</li>
                        ))}
                    </ul>
                    {hiddenCount > 0 && <p>{t('add.moreModels', { count: hiddenCount })}</p>}
                </div>
            )}
        </div>
    );
};

export default ConnectionTestResultMessage;
