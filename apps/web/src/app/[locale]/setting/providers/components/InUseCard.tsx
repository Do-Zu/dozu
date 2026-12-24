'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import PlanUsageLine from '@/components/ai/PlanUsageLine';
import type {
    ConnectionModelsState,
    ModelListFailure,
    ProviderActionResult,
} from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { getProviderStatus } from '@/utils/ai/providerView';
import ModelPicker from './ModelPicker';
import ProviderMeta from './ProviderMeta';
import ProviderMonogram from './ProviderMonogram';
import { ProviderStatusNote, ProviderStatusPill } from './ProviderStatus';

interface InUseCardProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    listFailure?: ModelListFailure;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onManage: (connection: ConnectionView) => void;
    onReplaceKey: (connection: ConnectionView) => void;
}

/** The Provider Connection Dozu uses, with its model. */
const InUseCard = ({
    connection,
    modelsState,
    listFailure,
    onSelectModel,
    onManage,
    onReplaceKey,
}: InUseCardProps) => {
    const t = useTranslations('providers');
    const status = getProviderStatus(connection, modelsState);
    // With nothing to choose from, the status line already says why, unless there is no status to give.
    const hasModelChoice =
        Boolean(connection.selectedModel) || Boolean(modelsState?.models.length) || Boolean(!modelsState && listFailure);

    // Full width under everything where the card is narrow, at the end of the first line where it is not.
    const actionClassName =
        'order-last h-11 w-full rounded-3xl [@container(min-width:640px)]:order-none [@container(min-width:640px)]:h-9 [@container(min-width:640px)]:w-auto';

    return (
        <section
            aria-label={t('inUse')}
            className="flex flex-wrap items-center gap-3 rounded-2xl border p-4 [container-type:inline-size] md:gap-y-4 md:px-6 md:pb-6 md:pt-5"
        >
            <p className="w-full text-xs font-semibold text-muted-foreground">{t('inUse')}</p>
            <div className="flex min-w-0 grow basis-full items-center gap-3 [@container(min-width:640px)]:basis-40">
                <ProviderMonogram
                    kind={connection.kind}
                    className="[@container(min-width:640px)]:size-11 [@container(min-width:640px)]:text-[15px]"
                />
                <div className="min-w-0 flex-1">
                    <p className="break-words text-base font-semibold [@container(min-width:640px)]:text-lg">
                        {connection.label}
                    </p>
                    <ProviderMeta connection={connection} />
                </div>
            </div>
            <ProviderStatusPill status={status} />
            {status?.type === 'needs-reentering' && (
                <Button type="button" size="sm" className={actionClassName} onClick={() => onReplaceKey(connection)}>
                    {t('panel.replaceKey')}
                </Button>
            )}
            <Button
                type="button"
                variant="outline"
                size="sm"
                className={actionClassName}
                aria-label={t('row.manageNamed', { label: connection.label })}
                data-manage-connection={connection.id}
                onClick={() => onManage(connection)}
            >
                {t('row.manage')}
            </Button>
            <ProviderStatusNote status={status} className="w-full" />
            {hasModelChoice && (
                <div className="w-full">
                    <ModelPicker
                        connection={connection}
                        modelsState={modelsState}
                        onSelectModel={onSelectModel}
                        listFailure={listFailure}
                        className="[@container(min-width:640px)]:max-w-[360px]"
                        triggerClassName="h-11 [@container(min-width:640px)]:h-10"
                        hideListError
                    />
                </div>
            )}
            {connection.status === 'ok' && (
                <PlanUsageLine kind={connection.kind} layout="inline" className="w-full border-t pt-3.5 text-[13px]" />
            )}
        </section>
    );
};

export default InUseCard;
