'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProviderPreset } from '@/constants/providerPresets';
import { useProviderConnections } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { splitConnections } from '@/utils/ai/providerView';
import AddConnectionDialog from './AddConnectionDialog';
import EmptyProvidersState from './EmptyProvidersState';
import { findManageButton } from './focusTargets';
import InUseCard from './InUseCard';
import ManageProviderPanel, { type ConnectionEdit } from './ManageProviderPanel';
import PlanNoticeDialog from './PlanNoticeDialog';
import ProviderList from './ProviderList';
import ProvidersSkeleton from './ProvidersSkeleton';
import RemoveConnectionDialog from './RemoveConnectionDialog';
import SecretStorageBanner from './SecretStorageBanner';

/** Settings > AI Providers: the Learner's Provider Connections, with their models and the default. */
const ProvidersPage = () => {
    const t = useTranslations('providers');
    const {
        connections,
        secretStorage,
        modelsByConnection,
        modelsError,
        reloadModels,
        loading,
        error,
        refresh,
        add,
        test,
        testSaved,
        remove,
        select,
        update,
    } = useProviderConnections();
    const [isAddDialogOpen, setIsAddDialogOpen] = useState<boolean>(false);
    const [initialPreset, setInitialPreset] = useState<ProviderPreset | null>(null);
    const [connectionToRemove, setConnectionToRemove] = useState<ConnectionView | null>(null);
    const [managed, setManaged] = useState<{ id: string; editing?: ConnectionEdit } | null>(null);
    // The connection whose "Use" was just pressed.
    const [usedId, setUsedId] = useState<string | null>(null);

    useEffect(() => {
        if (!usedId) return;
        // The row with that button is gone: follow the connection to the card, unless the focus is elsewhere by now.
        if (document.activeElement === document.body) findManageButton(usedId)?.focus();
        setUsedId(null);
    }, [usedId]);

    const isApiKeyDisabled = !secretStorage.available;
    const { inUse, others } = splitConnections(connections);
    // Looked up each time, so the panel shows the connection as it is now and closes once it is removed.
    const managedConnection = connections.find((connection) => connection.id === managed?.id) ?? null;
    const listFailure = modelsError ? { message: modelsError, onRetry: reloadModels } : undefined;
    const connectionActions = {
        onSelectModel: select,
        onManage: ({ id }: ConnectionView) => setManaged({ id }),
        onReplaceKey: ({ id }: ConnectionView) => setManaged({ id, editing: 'api-key' }),
    };

    const useFromList = async (connectionId: string, modelId: string) => {
        const result = await select(connectionId, modelId);
        if (result.ok) setUsedId(connectionId);
        return result;
    };

    const openAddDialog = (preset: ProviderPreset | null) => {
        setInitialPreset(preset);
        setIsAddDialogOpen(true);
    };

    const isFirstLoad = loading && connections.length === 0;

    return (
        <div className="flex flex-col gap-4 text-sm md:gap-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4">
                <div className="space-y-1">
                    <h2
                        className="rounded-md text-lg font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-xl"
                        tabIndex={-1}
                        data-providers-heading
                    >
                        {t('title')}
                    </h2>
                    <p className="max-w-[560px] text-muted-foreground">{t('subtitle')}</p>
                </div>
                {connections.length > 0 && (
                    <Button type="button" className="h-11 shrink-0 md:h-10" onClick={() => openAddDialog(null)}>
                        <Plus aria-hidden="true" />
                        {t('addConnection')}
                    </Button>
                )}
                {isFirstLoad && <Skeleton className="h-11 shrink-0 rounded-3xl dark:bg-muted md:h-10 md:w-40" />}
            </div>

            {!secretStorage.available && <SecretStorageBanner />}

            {error && (
                <Alert className="rounded-2xl border-transparent bg-destructive-soft text-destructive-soft-foreground">
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                        <span>{t('loadError')}</span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-3xl bg-transparent"
                            onClick={() => void refresh()}
                        >
                            {t('retry')}
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

            {isFirstLoad && <ProvidersSkeleton />}

            {!isFirstLoad && !error && connections.length === 0 && (
                <EmptyProvidersState onChoosePreset={openAddDialog} isApiKeyDisabled={isApiKeyDisabled} />
            )}

            {inUse && (
                <InUseCard
                    // Its error and busy state belong to one connection.
                    key={inUse.id}
                    connection={inUse}
                    modelsState={modelsByConnection[inUse.id]}
                    listFailure={listFailure}
                    {...connectionActions}
                />
            )}

            <ProviderList
                connections={others}
                modelsByConnection={modelsByConnection}
                hasDefault={inUse !== null}
                {...connectionActions}
                onSelectModel={useFromList}
            />

            <ManageProviderPanel
                connection={managedConnection}
                modelsByConnection={modelsByConnection}
                listFailure={listFailure}
                initialEditing={managed?.editing}
                onClose={() => setManaged(null)}
                onUpdate={update}
                onSelectModel={select}
                onTest={testSaved}
                onRemove={setConnectionToRemove}
            />

            <AddConnectionDialog
                isOpen={isAddDialogOpen}
                onOpenChange={setIsAddDialogOpen}
                initialPreset={initialPreset}
                isApiKeyDisabled={isApiKeyDisabled}
                hasConnections={connections.length > 0}
                onTest={test}
                onSave={add}
            />

            <PlanNoticeDialog connections={connections} isHeld={isAddDialogOpen} />

            <RemoveConnectionDialog
                connection={connectionToRemove}
                onClose={() => setConnectionToRemove(null)}
                onRemove={remove}
            />
        </div>
    );
};

export default ProvidersPage;
