'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProviderPreset } from '@/constants/providerPresets';
import { useProviderConnections } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';
import AddConnectionDialog from './AddConnectionDialog';
import ConnectionCard from './ConnectionCard';
import EmptyProvidersState from './EmptyProvidersState';
import ManageProviderPanel from './ManageProviderPanel';
import RemoveConnectionDialog from './RemoveConnectionDialog';
import SecretStorageBanner from './SecretStorageBanner';

/** Settings > AI Providers: the Learner's Provider Connections, with their models and the default. */
const ProvidersPage = () => {
    const t = useTranslations('providers');
    const { connections, secretStorage, modelsByConnection, loading, error, refresh, add, test, testSaved, remove, select } =
        useProviderConnections();
    const [isAddDialogOpen, setIsAddDialogOpen] = useState<boolean>(false);
    const [initialPreset, setInitialPreset] = useState<ProviderPreset | null>(null);
    const [connectionToRemove, setConnectionToRemove] = useState<ConnectionView | null>(null);
    const [managedConnectionId, setManagedConnectionId] = useState<string | null>(null);

    const isApiKeyDisabled = !secretStorage.available;
    const defaultConnectionId = connections.find((connection) => connection.isDefault)?.id ?? '';
    // Looked up each time, so the panel shows the connection as it is now and closes once it is removed.
    const managedConnection = connections.find((connection) => connection.id === managedConnectionId) ?? null;

    const openAddDialog = (preset: ProviderPreset | null) => {
        setInitialPreset(preset);
        setIsAddDialogOpen(true);
    };

    // The radio only changes which connection is the default; the model it already has is kept.
    const handleDefaultChange = async (connectionId: string) => {
        const connection = connections.find((candidate) => candidate.id === connectionId);
        if (!connection?.selectedModel) return;
        await select(connection.id, connection.selectedModel);
    };

    const isFirstLoad = loading && connections.length === 0;

    return (
        <div className="max-w-3xl space-y-6 p-6">
            <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                    <h1 className="text-xl font-semibold">{t('title')}</h1>
                    <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
                </div>
                {connections.length > 0 && (
                    <Button type="button" onClick={() => openAddDialog(null)}>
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

            {connections.length > 0 && (
                <RadioGroup
                    value={defaultConnectionId}
                    onValueChange={(connectionId) => void handleDefaultChange(connectionId)}
                    aria-label={t('card.defaultFor')}
                    className="gap-4"
                >
                    {connections.map((connection) => (
                        <ConnectionCard
                            key={connection.id}
                            connection={connection}
                            modelsState={modelsByConnection[connection.id]}
                            onSelectModel={select}
                            onManage={({ id }) => setManagedConnectionId(id)}
                        />
                    ))}
                </RadioGroup>
            )}

            <ManageProviderPanel
                connection={managedConnection}
                modelsByConnection={modelsByConnection}
                onClose={() => setManagedConnectionId(null)}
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
