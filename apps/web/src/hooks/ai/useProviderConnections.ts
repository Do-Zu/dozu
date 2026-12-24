import { useCallback, useEffect, useRef, useState } from 'react';
import {
    createConnection,
    deleteConnection,
    listConnections,
    listModels,
    selectModel,
    testNewConnection,
    testSavedConnection,
    updateConnection,
} from '@/services/ai/providerConnections.service';
import type {
    ConnectionModels,
    ConnectionTestResult,
    ConnectionView,
    CreateConnectionPayload,
    ProviderModel,
    SecretStorageStatus,
    TestConnectionPayload,
    UpdateConnectionPayload,
} from '@/types/ai/providerConnection';
import { readProviderRequestError, type ProviderRequestError } from '@/utils/ai/providerErrors';

const GENERIC_ERROR_MESSAGE = 'The Local Service could not complete the request.';

export type ProviderActionResult<TValue> = { ok: true; value: TValue } | { ok: false; error: ProviderRequestError };

export interface ConnectionModelsState {
    models: ProviderModel[];
    /** Set when the Provider could not be reached to list its models. */
    error?: string;
}

/** The model lists could not be asked for at all, as opposed to one Provider not answering. */
export interface ModelListFailure {
    message: string;
    onRetry: () => Promise<void>;
}

/**
 * The Learner's Provider Connections. The key is never kept here: it passes through `add`, `update` and `test`
 * and goes straight to the Local Service, which stores it encrypted. Results never contain it.
 */
export function useProviderConnections() {
    const [connections, setConnections] = useState<ConnectionView[]>([]);
    const [secretStorage, setSecretStorage] = useState<SecretStorageStatus>({ available: true });
    const [modelsByConnection, setModelsByConnection] = useState<Record<string, ConnectionModelsState>>({});
    const [modelsError, setModelsError] = useState<string | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const isMountedRef = useRef<boolean>(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const applyModels = useCallback((entries: ConnectionModels[]) => {
        const next: Record<string, ConnectionModelsState> = {};
        for (const entry of entries) {
            next[entry.connectionId] = { models: entry.models, error: entry.error };
        }
        setModelsByConnection(next);
        setModelsError(null);
    }, []);

    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await listConnections();
            if (!isMountedRef.current) return;
            setConnections(response.data.connections);
            setSecretStorage(response.data.secretStorage);

            // The models are a nicety: a failure here must not hide the connections.
            try {
                const modelsResponse = await listModels();
                if (isMountedRef.current) applyModels(modelsResponse.data.connections);
            } catch (requestError) {
                if (isMountedRef.current) {
                    setModelsByConnection({});
                    setModelsError(readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE).message);
                }
            }
        } catch (requestError) {
            if (isMountedRef.current) {
                setError(readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE).message);
            }
        } finally {
            if (isMountedRef.current) setLoading(false);
        }
    }, [applyModels]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    /** Asks for the model lists again without `loading`, which would take the page, and an open panel, away. */
    const reloadModels = useCallback(async () => {
        try {
            const response = await listModels();
            if (isMountedRef.current) applyModels(response.data.connections);
        } catch (requestError) {
            // The connections are still there; their status just says nothing about models.
            if (isMountedRef.current) {
                setModelsError(readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE).message);
            }
        }
    }, [applyModels]);

    const replaceConnection = useCallback((connection: ConnectionView) => {
        setConnections((current) =>
            current.map((existing) => {
                if (existing.id === connection.id) return connection;
                // Only one connection is the default.
                return connection.isDefault ? { ...existing, isDefault: false } : existing;
            }),
        );
    }, []);

    const test = useCallback(async (payload: TestConnectionPayload): Promise<ConnectionTestResult> => {
        try {
            return (await testNewConnection(payload)).data;
        } catch (requestError) {
            const { message, errorCode } = readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE);
            return { ok: false, error: { code: errorCode ?? 'request_failed', message } };
        }
    }, []);

    const testSaved = useCallback(async (connectionId: string): Promise<ConnectionTestResult> => {
        try {
            return (await testSavedConnection(connectionId)).data;
        } catch (requestError) {
            const { message, errorCode } = readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE);
            return { ok: false, error: { code: errorCode ?? 'request_failed', message } };
        }
    }, []);

    const add = useCallback(
        async (payload: CreateConnectionPayload): Promise<ProviderActionResult<ConnectionView>> => {
            try {
                const response = await createConnection(payload);
                const { connection, models } = response.data;
                if (isMountedRef.current) {
                    setConnections((current) => [
                        ...current.map((existing) =>
                            connection.isDefault ? { ...existing, isDefault: false } : existing,
                        ),
                        connection,
                    ]);
                    setModelsByConnection((current) => ({ ...current, [connection.id]: { models } }));
                }
                return { ok: true, value: connection };
            } catch (requestError) {
                return { ok: false, error: readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE) };
            }
        },
        [],
    );

    const update = useCallback(
        async (connectionId: string, payload: UpdateConnectionPayload): Promise<ProviderActionResult<ConnectionView>> => {
            try {
                const response = await updateConnection(connectionId, payload);
                if (isMountedRef.current) {
                    replaceConnection(response.data.connection);
                    if (payload.apiKey || payload.baseUrl) {
                        // What was listed with the old key or address no longer holds.
                        setModelsByConnection((current) => {
                            const next = { ...current };
                            delete next[connectionId];
                            return next;
                        });
                        void reloadModels();
                    }
                }
                return { ok: true, value: response.data.connection };
            } catch (requestError) {
                return { ok: false, error: readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE) };
            }
        },
        [replaceConnection, reloadModels],
    );

    const select = useCallback(
        async (connectionId: string, modelId: string): Promise<ProviderActionResult<ConnectionView>> => {
            try {
                const response = await selectModel({ connectionId, modelId });
                if (isMountedRef.current) replaceConnection(response.data.connection);
                return { ok: true, value: response.data.connection };
            } catch (requestError) {
                return { ok: false, error: readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE) };
            }
        },
        [replaceConnection],
    );

    const remove = useCallback(async (connectionId: string): Promise<ProviderActionResult<null>> => {
        try {
            await deleteConnection(connectionId);
            if (isMountedRef.current) {
                setConnections((current) => current.filter((existing) => existing.id !== connectionId));
                setModelsByConnection((current) => {
                    const next = { ...current };
                    delete next[connectionId];
                    return next;
                });
                // Removing the default may promote another connection: ask the Local Service who the default is now.
                void refresh();
            }
            return { ok: true, value: null };
        } catch (requestError) {
            return { ok: false, error: readProviderRequestError(requestError, GENERIC_ERROR_MESSAGE) };
        }
    }, [refresh]);

    return {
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
    };
}
