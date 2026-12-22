import type { ConnectionModels, ConnectionView, SelectModelPayload } from '@/types/ai/providerConnection';

/**
 * The model the lesson chat shows and changes, with no React in it. It is the Learner's one default model, the same
 * one Settings shows and every AI feature uses. Saved connections are read from the Local Service; their model lists
 * are asked of the Providers only when the list is opened.
 */

export interface IChatModelState {
    /** Null until the saved connections have been read. */
    connections: ConnectionView[] | null;
    /** By connection. Null until the Providers have been asked. */
    models: Record<string, ConnectionModels> | null;
    loadingModels: boolean;
    modelsFailed: boolean;
    saving: boolean;
    saveError: string | null;
}

export interface IChatModelStoreConfig {
    listConnections: () => Promise<ConnectionView[]>;
    listModels: () => Promise<ConnectionModels[]>;
    selectModel: (payload: SelectModelPayload) => Promise<ConnectionView>;
}

export interface IChatModel {
    connection: ConnectionView;
    modelId: string;
}

/** The default connection's model; `null` while none is chosen. */
export function currentChatModel(connections: ConnectionView[] | null): IChatModel | null {
    const connection = connections?.find((candidate) => candidate.isDefault);
    return connection?.selectedModel ? { connection, modelId: connection.selectedModel } : null;
}

const INITIAL: IChatModelState = {
    connections: null,
    models: null,
    loadingModels: false,
    modelsFailed: false,
    saving: false,
    saveError: null,
};

export function createChatModelStore(config: IChatModelStoreConfig) {
    let state = INITIAL;
    /** Counts choices made here, so a slower read does not undo a newer one. */
    let revision = 0;
    const listeners = new Set<() => void>();

    const update = (patch: Partial<IChatModelState>) => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
    };

    return {
        /** Reads the saved connections. Safe to call on every visit: Settings may have changed them. */
        async load(): Promise<void> {
            const before = revision;
            try {
                const connections = await config.listConnections();
                if (before === revision) update({ connections });
            } catch {
                // Without them the chat shows no model, as it did before there was a picker.
                if (!state.connections) update({ connections: [] });
            }
        },

        /** Asks every Provider what it offers. The last lists stay on screen while the new ones come. */
        async loadModels(): Promise<void> {
            if (state.loadingModels) return;
            update({ loadingModels: true, modelsFailed: false, saveError: null });
            try {
                const entries = await config.listModels();
                update({
                    models: Object.fromEntries(entries.map((entry) => [entry.connectionId, entry])),
                    loadingModels: false,
                });
            } catch {
                update({ loadingModels: false, modelsFailed: true });
            }
        },

        /** Makes this the Learner's model. Answers whether it was saved. */
        async select(connectionId: string, modelId: string): Promise<boolean> {
            if (state.saving) return false;
            update({ saving: true, saveError: null });
            try {
                const saved = await config.selectModel({ connectionId, modelId });
                revision += 1;
                update({
                    saving: false,
                    // only one connection is the default
                    connections: (state.connections ?? []).map((connection) =>
                        connection.id === saved.id ? saved : { ...connection, isDefault: false },
                    ),
                });
                return true;
            } catch (error) {
                update({ saving: false, saveError: error instanceof Error ? error.message : String(error) });
                return false;
            }
        },

        getState: () => state,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}

export type ChatModelStore = ReturnType<typeof createChatModelStore>;
