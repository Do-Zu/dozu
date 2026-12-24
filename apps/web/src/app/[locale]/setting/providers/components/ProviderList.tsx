'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ConnectionModelsState, ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { getProviderStatus } from '@/utils/ai/providerView';
import ProviderMeta from './ProviderMeta';
import ProviderMonogram from './ProviderMonogram';
import { ProviderStatusNote, ProviderStatusPill } from './ProviderStatus';

interface ProviderRowProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onManage: (connection: ConnectionView) => void;
    onReplaceKey: (connection: ConnectionView) => void;
}

/** Taller where the row is stacked, to be easier to press. */
const ACTION = 'h-10 rounded-3xl [@container(min-width:640px)]:h-9';

// The row is one line where the list is wide enough for its columns, and stacked where it is not.
const ProviderRow = ({ connection, modelsState, onSelectModel, onManage, onReplaceKey }: ProviderRowProps) => {
    const t = useTranslations('providers');
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const status = getProviderStatus(connection, modelsState);
    const { selectedModel } = connection;
    const isUnavailable = connection.status === 'secret_missing';
    const modelLabel = modelsState?.models.find((model) => model.id === selectedModel)?.label ?? selectedModel;

    const handleUse = async (modelId: string) => {
        if (isSaving) return;
        setIsSaving(true);
        const result = await onSelectModel(connection.id, modelId);
        setIsSaving(false);

        toast(
            result.ok
                ? { description: t('modelPicker.saved', { model: modelId }), className: 'rounded-2xl' }
                : {
                      description: t('modelPicker.saveFailed', { message: result.error.message }),
                      variant: 'destructive',
                      className: 'rounded-2xl',
                  },
        );
    };

    return (
        <li className="space-y-2.5 px-4 py-3.5">
            <div className="flex flex-col gap-2.5 [@container(min-width:640px)]:flex-row [@container(min-width:640px)]:items-center [@container(min-width:640px)]:gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                    <ProviderMonogram kind={connection.kind} />
                    <div className="min-w-0">
                        <p className="break-words font-semibold">{connection.label}</p>
                        <ProviderMeta connection={connection} />
                    </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2 [@container(min-width:640px)]:w-[170px] [@container(min-width:640px)]:shrink-0 [@container(min-width:640px)]:flex-col [@container(min-width:640px)]:items-start [@container(min-width:640px)]:gap-1">
                    <span className="break-all text-sm-compact">{modelLabel ?? t('row.noModelYet')}</span>
                    <ProviderStatusPill status={status} />
                </div>
                <div className="flex gap-2 [&>button]:flex-1 [@container(min-width:640px)]:min-w-[220px] [@container(min-width:640px)]:shrink-0 [@container(min-width:640px)]:justify-end [@container(min-width:640px)]:[&>button]:flex-none">
                    {status?.type === 'needs-reentering' && (
                        <Button type="button" size="sm" className={ACTION} onClick={() => onReplaceKey(connection)}>
                            {t('panel.replaceKey')}
                        </Button>
                    )}
                    {!isUnavailable && selectedModel && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            // Not `disabled`, which would drop the keyboard focus on the page.
                            className={cn(ACTION, 'aria-disabled:opacity-50')}
                            aria-disabled={isSaving}
                            aria-label={t('row.useNamed', { label: connection.label })}
                            onClick={() => void handleUse(selectedModel)}
                        >
                            {t('row.use')}
                        </Button>
                    )}
                    {!isUnavailable && !selectedModel && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className={ACTION}
                            onClick={() => onManage(connection)}
                        >
                            {t('modelPicker.placeholder')}
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={ACTION}
                        aria-label={t('row.manageNamed', { label: connection.label })}
                        data-manage-connection={connection.id}
                        onClick={() => onManage(connection)}
                    >
                        {t('row.manage')}
                    </Button>
                </div>
            </div>
            <ProviderStatusNote status={status} />
        </li>
    );
};

interface ProviderListProps extends Pick<ProviderRowProps, 'onSelectModel' | 'onManage' | 'onReplaceKey'> {
    connections: ConnectionView[];
    modelsByConnection: Record<string, ConnectionModelsState>;
    /** Whether one connection is set apart as in use, which makes these the "other" ones. */
    hasDefault: boolean;
}

/** The Provider Connections Dozu is not using, one row each. */
const ProviderList = ({ connections, modelsByConnection, hasDefault, ...actions }: ProviderListProps) => {
    const t = useTranslations('providers');
    if (connections.length === 0) return null;
    const heading = hasDefault ? t('otherProviders') : t('allProviders');

    return (
        <section aria-label={heading}>
            <h3 className="mb-2 text-sm font-semibold">{heading}</h3>
            <ul className="divide-y overflow-hidden rounded-2xl border [container-type:inline-size]">
                {connections.map((connection) => (
                    <ProviderRow
                        key={connection.id}
                        connection={connection}
                        modelsState={modelsByConnection[connection.id]}
                        {...actions}
                    />
                ))}
            </ul>
        </section>
    );
};

export default ProviderList;
