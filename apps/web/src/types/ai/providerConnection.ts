/** A kind of Provider the Local Service defines (apps/api/src/ai/providers). */
export type ProviderKind = string;

export type ProviderAuthType = 'api-key' | 'none' | 'oauth';

/** `secret_missing`: the saved key can no longer be read on this computer, so the Learner must enter it again. */
export type ConnectionStatus = 'ok' | 'secret_missing';

/** A Provider Connection as the Local Service shows it. It never contains the key, only a short hint. */
export interface ConnectionView {
    id: string;
    kind: ProviderKind;
    label: string;
    baseUrl: string | null;
    authType: ProviderAuthType;
    keyHint: string | null;
    status: ConnectionStatus;
    isDefault: boolean;
    selectedModel: string | null;
}

export interface ProviderModel {
    id: string;
    label?: string;
    contextWindow?: number;
}

export interface SecretStorageStatus {
    available: boolean;
    backend?: string;
}

/** GET /api/ai/connections */
export interface ConnectionsResponse {
    connections: ConnectionView[];
    secretStorage: SecretStorageStatus;
}

export interface ConnectionTestError {
    code: string;
    message: string;
}

/** POST /api/ai/connections/test and POST /api/ai/connections/:id/test. Nothing is saved by a test. */
export type ConnectionTestResult = { ok: true; models: ProviderModel[] } | { ok: false; error: ConnectionTestError };

/** Body of POST /api/ai/connections/test. The key is sent here and never returned. */
export interface TestConnectionPayload {
    kind: ProviderKind;
    baseUrl?: string;
    apiKey?: string;
}

/** Body of POST /api/ai/connections. */
export interface CreateConnectionPayload extends TestConnectionPayload {
    label: string;
    makeDefault?: boolean;
    /** For a sign-in Provider: what the Desktop App's sign-in returned. */
    signInId?: string;
}

/** Body of PATCH /api/ai/connections/:id. Changing baseUrl needs apiKey in the same call if the connection uses one. */
export interface UpdateConnectionPayload {
    label?: string;
    apiKey?: string;
    baseUrl?: string;
}

export interface CreateConnectionResponse {
    connection: ConnectionView;
    models: ProviderModel[];
}

export interface ConnectionResponse {
    connection: ConnectionView;
}

/** PUT /api/ai/selection: makes this connection the Learner's default and stores the model. */
export interface SelectModelPayload {
    connectionId: string;
    modelId: string;
}

export interface ConnectionModels {
    connectionId: string;
    label: string;
    kind: ProviderKind;
    models: ProviderModel[];
    error?: string;
}

/** GET /api/ai/models */
export interface ModelsResponse {
    connections: ConnectionModels[];
}

export interface DeleteConnectionResponse {
    ok: boolean;
}
