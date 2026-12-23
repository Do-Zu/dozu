'use client';

import { useState } from 'react';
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
import InUseCard from './InUseCard';
import ManageProviderPanel, { type ConnectionEdit } from './ManageProviderPanel';
import ProviderList from './ProviderList';
import RemoveConnectionDialog from './RemoveConnectionDialog';
import SecretStorageBanner from './SecretStorageBanner';

/** Settings > AI Providers: the Learner's Provider Connections, with their models and the default. */
const ProvidersPage = () => {
    const t = useTranslations('providers');
    const {
        connections,
        secretStorage,
        modelsByConnection,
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

    const isApiKeyDisabled = !secretStorage.available;
    const { inUse, others } = splitConnections(connections);
    // Looked up each time, so the panel shows the connection as it is now and closes once it is removed.
    const managedConnection = connections.find((connection) => connection.id === managed?.id) ?? null;
    const connectionActions = {
        onSelectModel: select,
        onManage: ({ id }: ConnectionView) => setManaged({ id }),
        onReplaceKey: ({ id }: ConnectionView) => setManaged({ id, editing: 'api-key' }),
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
                    <h2 className="text-lg font-semibold md:text-xl">{t('title')}</h2>
                    <p className="max-w-[560px] text-muted-foreground">{t('subtitle')}</p>
                </div>
                {connections.length > 0 && (
                    <Button type="button" className="h-11 shrink-0 md:h-10" onClick={() => openAddDialog(null)}>
                        <Plus aria-hidden="true" />
                        {t('addConnection')}
                    </Button>
                )}
            </div>

            {!secretStorage.available && <SecretStorageBanner />}

            {error && (
                <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-4">
                        <span>{t('loadError')}</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
                            {t('retry')}
                        </Button>
                    </AlertDescription>
                </Alert>
            )}

            {isFirstLoad && (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton className="h-32 w-full" />
                    <Skeleton className="h-32 w-full" />
                </div>
            )}

            {!isFirstLoad && !error && connections.length === 0 && (
                <EmptyProvidersState onChoosePreset={openAddDialog} isApiKeyDisabled={isApiKeyDisabled} />
            )}

            {inUse && (
                <InUseCard
                    connection={inUse}
                    modelsState={modelsByConnection[inUse.id]}
                    {...connectionActions}
                />
            )}

            <ProviderList
                connections={others}
                modelsByConnection={modelsByConnection}
                hasDefault={inUse !== null}
                {...connectionActions}
            />

            <ManageProviderPanel
                connection={managedConnection}
                modelsByConnection={modelsByConnection}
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

            <RemoveConnectionDialog
                connection={connectionToRemove}
                onClose={() => setConnectionToRemove(null)}
                onRemove={remove}
            />
        </div>
    );
};

export default ProvidersPage;
