'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ConnectionModelsState, ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { getProviderStatus } from '@/utils/ai/providerView';
import ModelPicker from './ModelPicker';
import ProviderMeta from './ProviderMeta';
import ProviderMonogram from './ProviderMonogram';
import { ProviderStatusNote, ProviderStatusPill } from './ProviderStatus';

interface InUseCardProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onManage: (connection: ConnectionView) => void;
    onReplaceKey: (connection: ConnectionView) => void;
}

/** The Provider Connection Dozu uses, with its model. */
const InUseCard = ({ connection, modelsState, onSelectModel, onManage, onReplaceKey }: InUseCardProps) => {
    const t = useTranslations('providers');
    const status = getProviderStatus(connection, modelsState);
    // With nothing to choose from, the status line already says why.
    const hasModelChoice = Boolean(connection.selectedModel) || Boolean(modelsState?.models.length);

    return (
        <section aria-label={t('inUse')} className="flex flex-col gap-4 rounded-2xl border p-4 md:px-6 md:pb-6 md:pt-5">
            <p className="text-xs font-semibold text-muted-foreground">{t('inUse')}</p>
            <div className="flex flex-wrap items-center gap-3">
                <ProviderMonogram kind={connection.kind} className="size-11 text-[15px]" />
                <div className="min-w-0 flex-1 basis-40">
                    <p className="break-words text-lg font-semibold">{connection.label}</p>
                    <ProviderMeta connection={connection} />
                </div>
                <ProviderStatusPill status={status} />
                {status?.type === 'needs-reentering' && (
                    <Button type="button" size="sm" className="rounded-3xl" onClick={() => onReplaceKey(connection)}>
                        {t('panel.replaceKey')}
                    </Button>
                )}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-3xl"
                    aria-label={t('row.manageNamed', { label: connection.label })}
                    onClick={() => onManage(connection)}
                >
                    {t('row.manage')}
                </Button>
            </div>
            <ProviderStatusNote status={status} />
            {hasModelChoice && (
                <ModelPicker
                    connection={connection}
                    modelsState={modelsState}
                    onSelectModel={onSelectModel}
                    className="max-w-[360px]"
                    hideListError
                />
            )}
        </section>
    );
};

export default InUseCard;
