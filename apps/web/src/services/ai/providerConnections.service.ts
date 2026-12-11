import { deleteRequest, getRequest, patchRequest, postRequest, putRequest } from '@/api/api';
import type { ApiResponse } from '@/api/type';
import type {
    ConnectionResponse,
    ConnectionsResponse,
    ConnectionTestResult,
    CreateConnectionPayload,
    CreateConnectionResponse,
    DeleteConnectionResponse,
    ModelsResponse,
    SelectModelPayload,
    TestConnectionPayload,
    UpdateConnectionPayload,
} from '@/types/ai/providerConnection';

const BASE_URL = '/ai';

/**
 * The Learner's Provider Connections, served by the Local Service. Each function answers with the response
 * envelope ({ status, message, code, data }), like the other services. A key goes out only in the body of
 * test, create and update calls; no response ever carries it back (only a keyHint).
 */

/** GET /api/ai/connections: every saved connection, and whether the OS can encrypt a key. */
export const listConnections = () => getRequest<unknown, ConnectionsResponse>(`${BASE_URL}/connections`);

/** POST /api/ai/connections/test: checks a key or address and lists its models. Saves nothing. */
export const testNewConnection = (payload: TestConnectionPayload) =>
    postRequest<TestConnectionPayload, ConnectionTestResult>(`${BASE_URL}/connections/test`, payload);

/** POST /api/ai/connections: tests, then saves the connection (key encrypted by the OS). */
export const createConnection = (payload: CreateConnectionPayload) =>
    postRequest<CreateConnectionPayload, CreateConnectionResponse>(`${BASE_URL}/connections`, payload);

/** POST /api/ai/connections/:id/test: tests a saved connection with the secret the Local Service already holds. */
export const testSavedConnection = (connectionId: string) =>
    postRequest<Record<string, never>, ConnectionTestResult>(
        `${BASE_URL}/connections/${encodeURIComponent(connectionId)}/test`,
        {},
    );

/** PATCH /api/ai/connections/:id: rename, or re-enter the key. Changing baseUrl needs apiKey in the same call. */
export const updateConnection = (connectionId: string, payload: UpdateConnectionPayload) =>
    patchRequest<UpdateConnectionPayload, ConnectionResponse>(
        `${BASE_URL}/connections/${encodeURIComponent(connectionId)}`,
        payload,
    );

/** DELETE /api/ai/connections/:id: removes the connection and deletes its key from this computer. */
export const deleteConnection = (connectionId: string) =>
    deleteRequest<void, ApiResponse<DeleteConnectionResponse>>(
        `${BASE_URL}/connections/${encodeURIComponent(connectionId)}`,
    );

/** PUT /api/ai/selection: makes the connection the Learner's default and stores the chosen model. */
export const selectModel = (payload: SelectModelPayload) =>
    putRequest<SelectModelPayload, ConnectionResponse>(`${BASE_URL}/selection`, payload);

/** GET /api/ai/models: the models of every connection, with a per-connection error if one could not be reached. */
export const listModels = () => getRequest<unknown, ModelsResponse>(`${BASE_URL}/models`);
