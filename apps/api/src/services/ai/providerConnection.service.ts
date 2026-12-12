import { randomUUID } from 'node:crypto';
import { ProviderError } from '@/ai/errors';
import { parseModelSelection } from '@/ai/modelSelection';
import { listProviderModels } from '@/ai/providerModels';
import { findProvider, type ProviderDefinition } from '@/ai/providers';
import { getSecretStore, SecretStoreError, type SecretStore } from '@/ai/secretStore';
import type { ProviderAuthType, ProviderKind, ProviderModel } from '@/ai/types';
import { BadRequest, CodedError, NotFoundError } from '@/core/error';
import { providerConnectionRepo } from '@/repositories/ai/providerConnection.repo';
import type { ProviderConnectionRepo, ProviderConnectionRow } from '@/repositories/ai/providerConnection.repo';
import logger from '@/utils/logger';

/**
 * Provider Connections as the Settings page sees them (#79). The key is only ever passed on: to the Provider when it
 * is tested, and to the secret store (the Desktop App's main process, ADR 0010) when it is saved. It is never put in a
 * row, a log line, an error or a returned object.
 */

export interface ConnectionView {
    id: string;
    kind: ProviderKind;
    label: string;
    baseUrl: string | null;
    authType: ProviderAuthType;
    /** The last characters of the stored key, for display. */
    keyHint: string | null;
    /** `secret_missing`: the key or sign-in is not in the secret store (restored profile, other computer). */
    status: 'ok' | 'secret_missing';
    isDefault: boolean;
    selectedModel: string | null;
}

export interface SecretStorageView {
    available: boolean;
    backend?: string;
}

/** Why a test failed. Stable: the Settings page branches on it. */
export type ConnectionErrorCode =
    | 'invalid_input'
    | 'provider_rejected_key'
    | 'provider_unreachable'
    | 'not_openai_compatible'
    | 'provider_rate_limited'
    | 'provider_error'
    | 'secret_missing';

export interface ConnectionTestFailure {
    code: ConnectionErrorCode;
    message: string;
}

export type ConnectionTestResult =
    | { ok: true; models: ProviderModel[] }
    | { ok: false; error: ConnectionTestFailure };

/** What the Settings page may send. Everything is optional here: the service says what is missing. */
export interface ConnectionInput {
    kind?: string | null;
    label?: string | null;
    baseUrl?: string | null;
    apiKey?: string | null;
    makeDefault?: boolean | null;
    /** For a sign-in Provider: the id the Desktop App stored the tokens under. It becomes the connection id. */
    signInId?: string | null;
}

type FetchImpl = Parameters<typeof listProviderModels>[1];

export interface ProviderConnectionServiceDeps {
    repo: ProviderConnectionRepo;
    /** The secret store, or a throw when there is none (the Website development build). */
    getSecrets: () => SecretStore;
    /** Replaceable so a test needs no network. */
    fetchImpl?: FetchImpl;
}

const LABEL_MAX = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STORAGE_UNAVAILABLE_MESSAGE =
    'This computer cannot encrypt secrets, so API-key providers cannot be added yet. Local addresses without a key still work.';

type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

interface Draft {
    /** Set for a saved connection. */
    id?: string;
    kind: ProviderKind;
    baseUrl?: string;
    apiKey?: string;
}

type Probe =
    | { ok: true; models: ProviderModel[]; baseUrl?: string }
    | { ok: false; error: ConnectionTestFailure; providerStatus?: number };

/** Blank means "not sent": a form field the Learner left empty. */
const clean = (value: string | null | undefined): string | undefined => value?.trim() || undefined;

const invalidInput = (message: string): CodedError => new CodedError(message, 400, 'invalid_input');
const storageUnavailable = (): CodedError =>
    new CodedError(STORAGE_UNAVAILABLE_MESSAGE, 503, 'SECRET_STORAGE_UNAVAILABLE');

function isLocalOrPrivateHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host === '[::1]') return true;
    const octets = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!octets) return false;
    const [a, b] = [Number(octets[1]), Number(octets[2])];
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** An http(s) address with no credentials, query or fragment and no trailing slash. */
function checkBaseUrl(raw: string): Checked<string> {
    if (!URL.canParse(raw)) return { ok: false, message: 'The address is not a valid URL. It should look like https://example.com or http://localhost:11434.' };
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { ok: false, message: 'The address must start with http:// or https://.' };
    }
    if (url.username || url.password) {
        return { ok: false, message: 'The address must not contain a user name or password. Enter the key in the key field.' };
    }
    if (url.search || url.hash || raw.includes('?') || raw.includes('#')) {
        return { ok: false, message: 'The address must not contain a query (?) or a fragment (#).' };
    }
    return { ok: true, value: `${url.origin}${url.pathname.replace(/\/+$/, '')}` };
}

/** A key goes over plain http only to this computer or a private network. Returns why not, or undefined. */
function keyTransportProblem(baseUrl: string | undefined, apiKey: string | undefined): string | undefined {
    if (!apiKey || !baseUrl) return undefined;
    const url = new URL(baseUrl);
    if (url.protocol === 'http:' && !isLocalOrPrivateHost(url.hostname)) {
        return 'Refusing to send a key over an unencrypted connection. Use an https:// address, or an address on this computer or your own network.';
    }
    return undefined;
}

/** The one place the rules of "kind, address, key" live. Used by test and by add. */
function checkDraft(input: ConnectionInput): Checked<Draft> {
    const provider = findProvider(input.kind);
    if (!provider) return { ok: false, message: 'Choose which kind of provider this is.' };
    if (provider.auth === 'oauth') return { ok: false, message: 'Sign in to add this provider.' };
    const { kind } = provider;

    const apiKey = clean(input.apiKey);
    const rawUrl = clean(input.baseUrl);
    let baseUrl: string | undefined;
    if (rawUrl) {
        const checked = checkBaseUrl(rawUrl);
        if (!checked.ok) return checked;
        baseUrl = checked.value;
    }

    if (provider.requiresAddress && !baseUrl) {
        return { ok: false, message: 'Enter the address of the provider, for example http://localhost:11434.' };
    }
    if (provider.auth === 'api-key' && !apiKey) {
        return { ok: false, message: 'Enter an API key for this provider.' };
    }
    const refused = keyTransportProblem(baseUrl, apiKey);
    if (refused) return { ok: false, message: refused };

    return { ok: true, value: { kind, baseUrl, apiKey } };
}

function checkLabel(raw: string | null | undefined): Checked<string> {
    const label = (raw ?? '').trim();
    if (label.length < 1 || label.length > LABEL_MAX) {
        return { ok: false, message: `Give the connection a name of 1 to ${LABEL_MAX} characters.` };
    }
    return { ok: true, value: label };
}

const hasNoPath = (baseUrl: string): boolean => new URL(baseUrl).pathname === '/';

/** What the Learner can do about a failed model list. Built from the status and the address only, never the key. */
function describeFailure(error: unknown, kind: ProviderKind, baseUrl: string | undefined): ConnectionTestFailure & { providerStatus?: number } {
    const status = error instanceof ProviderError ? error.providerStatus : undefined;
    const provider = findProvider(kind);

    if (status === 401 || status === 403) {
        return {
            code: 'provider_rejected_key',
            message:
                provider?.auth === 'oauth'
                    ? 'The provider did not accept this sign-in. Sign in again.'
                    : 'The provider rejected this key. Check that you copied it completely.',
            providerStatus: status,
        };
    }
    if (status === 429) {
        return {
            code: 'provider_rate_limited',
            message: 'The provider is limiting requests right now. Wait a moment and try again.',
            providerStatus: status,
        };
    }
    if (error instanceof ProviderError && status === 502 && error.message.startsWith('Could not reach')) {
        const where = baseUrl ? new URL(baseUrl).origin : 'the provider';
        return {
            code: 'provider_unreachable',
            message: `Could not reach ${where}. Check the address, your internet connection, and that the provider is running.`,
            providerStatus: status,
        };
    }
    // A 404, or an answer that is not a model list, on an address we only know by its URL: not the server we expect.
    if (provider?.requiresAddress && (status === 404 || !(error instanceof ProviderError))) {
        return {
            code: 'not_openai_compatible',
            message:
                'This address answered, but it does not look like an OpenAI-compatible server (no model list at /models or /v1/models). Check the address.',
            providerStatus: status,
        };
    }
    return {
        code: 'provider_error',
        message: status
            ? `The provider answered with an error (HTTP ${status}). Try again later.`
            : 'The provider answered with something unexpected. Try again later.',
        providerStatus: status,
    };
}

/** Builds the service over a repo, a secret store and a fetch, so tests inject fakes. */
export function createProviderConnectionService({ repo, getSecrets, fetchImpl }: ProviderConnectionServiceDeps) {
    /** The secret store, or undefined when there is none. */
    const secretsOf = (): Promise<SecretStore | undefined> =>
        Promise.resolve()
            .then(() => getSecrets())
            .catch(() => undefined);

    /** The store only when it can encrypt right now. An unreachable Desktop App counts as unavailable. */
    const storageOf = async (): Promise<{ store?: SecretStore; status: SecretStorageView }> => {
        const store = await secretsOf();
        if (!store) return { status: { available: false } };
        const status = await store.status().catch((): SecretStorageView => ({ available: false }));
        const view: SecretStorageView = status.backend
            ? { available: status.available, backend: status.backend }
            : { available: status.available };
        return { store: status.available ? store : undefined, status: view };
    };

    /** Which connections have a key in the store and its hint; undefined when the store cannot be asked. */
    const hintsOf = (store: SecretStore | undefined): Promise<Map<string, string> | undefined> =>
        store
            ? store.describe().then(
                  entries => new Map(entries.map(entry => [entry.id, entry.hint])),
                  () => undefined
              )
            : Promise.resolve(undefined);

    const toView = (row: ProviderConnectionRow, hints: Map<string, string> | undefined): ConnectionView => {
        const hint = row.authType === 'api-key' ? hints?.get(row.id) : undefined;
        const secretMissing = row.authType !== 'none' && !(hints?.has(row.id) ?? false);
        return {
            id: row.id,
            kind: row.kind,
            label: row.label,
            baseUrl: row.baseUrl,
            authType: row.authType,
            keyHint: hint ?? null,
            status: secretMissing ? 'secret_missing' : 'ok',
            isDefault: row.isDefault,
            selectedModel: row.selectedModel,
        };
    };

    /** A view for one row, asking the store only when the row has a key or a sign-in. */
    const viewOf = async (row: ProviderConnectionRow): Promise<ConnectionView> => {
        if (row.authType === 'none') return toView(row, undefined);
        const { store } = await storageOf();
        return toView(row, await hintsOf(store));
    };

    const findRow = async (id: string): Promise<ProviderConnectionRow> => {
        const row = UUID.test(id) ? await repo.getById(id) : undefined;
        if (!row) throw new NotFoundError('This connection no longer exists.');
        return row;
    };

    const tryAddress = (draft: Draft, baseUrl: string | undefined): Promise<Probe> =>
        listProviderModels({ id: draft.id ?? 'draft', kind: draft.kind, baseUrl, apiKey: draft.apiKey }, fetchImpl).then(
            (models): Probe => ({ ok: true, models, baseUrl }),
            (error: unknown): Probe => {
                const { providerStatus, ...failure } = describeFailure(error, draft.kind, baseUrl);
                return { ok: false, error: failure, providerStatus };
            }
        );

    /**
     * Asks the Provider for its models: the one test behind "Test", "Add" and "Change key". A local runner given
     * without a path (http://localhost:11434) that answers 404 is asked again at /v1, and that address is the one kept.
     */
    const probe = async (draft: Draft): Promise<Probe> => {
        const first = await tryAddress(draft, draft.baseUrl);
        const fallbackPath = findProvider(draft.kind)?.fallbackPath;
        const canRetry =
            !first.ok &&
            first.providerStatus === 404 &&
            fallbackPath !== undefined &&
            draft.baseUrl !== undefined &&
            hasNoPath(draft.baseUrl);
        if (!canRetry || !draft.baseUrl) return first;
        return tryAddress(draft, `${draft.baseUrl}${fallbackPath}`);
    };

    const toResult = (probed: Probe): ConnectionTestResult =>
        probed.ok ? { ok: true, models: probed.models } : { ok: false, error: probed.error };

    const requireProbe = async (draft: Draft): Promise<Extract<Probe, { ok: true }>> => {
        const probed = await probe(draft);
        if (!probed.ok) throw new CodedError(probed.error.message, 422, probed.error.code);
        return probed;
    };

    /** Writes the key. Whatever went wrong, the Learner is told the same thing and nothing about the key. */
    const putSecret = (store: SecretStore, id: string, apiKey: string): Promise<void> =>
        store.put(id, apiKey).catch(() => {
            throw new CodedError(
                'The key could not be saved on this computer. Try again in a moment.',
                503,
                'SECRET_STORAGE_UNAVAILABLE'
            );
        });

    /** Saves a row and, for the first connection or on request, makes it the default. */
    const saveRow = async (
        values: { id: string; kind: ProviderKind; label: string; baseUrl: string | null; authType: ProviderAuthType },
        makeDefault: boolean,
        store: SecretStore | undefined
    ): Promise<ProviderConnectionRow> => {
        const isFirst = (await repo.list()).length === 0;
        const inserted = await repo.insert({ ...values, isDefault: isFirst }).catch(async (error: unknown) => {
            if (store && values.authType !== 'none') {
                await store
                    .delete(values.id)
                    .catch(() => logger.warn('A connection could not be saved and its key could not be removed', { connectionId: values.id }));
            }
            throw error;
        });
        return makeDefault && !inserted.isDefault ? ((await repo.setDefault(values.id)) ?? inserted) : inserted;
    };

    /** The Desktop App signed in and holds the tokens under `signInId`; check them and save the connection. */
    const addSignedIn = async (
        input: ConnectionInput,
        provider: ProviderDefinition
    ): Promise<{ connection: ConnectionView; models: ProviderModel[] }> => {
        if (clean(input.apiKey) || clean(input.baseUrl)) {
            throw invalidInput('A sign-in provider takes no key or address.');
        }
        const label = checkLabel(input.label);
        if (!label.ok) throw invalidInput(label.message);

        const { store } = await storageOf();
        if (!store) throw storageUnavailable();

        const id = clean(input.signInId);
        const token =
            id && UUID.test(id) && !(await repo.getById(id))
                ? await store.get(id).then(secret => secret.value, () => undefined)
                : undefined;
        if (!id || token === undefined) throw invalidInput('This sign-in was not found. Sign in again.');

        const probed = await requireProbe({ id, kind: provider.kind, apiKey: token });
        const row = await saveRow(
            { id, kind: provider.kind, label: label.value, baseUrl: null, authType: 'oauth' },
            input.makeDefault === true,
            store
        );
        return { connection: await viewOf(row), models: probed.models };
    };

    return {
        /** Every connection with its status, and whether keys can be stored here. Never fails because storage is down. */
        async list(): Promise<{ connections: ConnectionView[]; secretStorage: SecretStorageView }> {
            const [rows, storage] = await Promise.all([repo.list(), storageOf()]);
            const hints = await hintsOf(storage.store);
            return {
                connections: rows.map(row => toView(row, hints)),
                secretStorage: hints || !storage.status.available ? storage.status : { available: false },
            };
        },

        /** Tests an address and key that are not saved. Saves nothing. */
        async testDraft(input: ConnectionInput): Promise<ConnectionTestResult> {
            const checked = checkDraft(input);
            if (!checked.ok) return { ok: false, error: { code: 'invalid_input', message: checked.message } };
            return toResult(await probe(checked.value));
        },

        /** Tests a saved connection with its saved address and key or sign-in. */
        async testStored(id: string): Promise<ConnectionTestResult> {
            const row = await findRow(id);
            let apiKey: string | undefined;
            if (row.authType !== 'none') {
                const store = await secretsOf();
                let failure: unknown;
                apiKey = store
                    ? await store.get(row.id).then(
                          secret => secret.value,
                          (error: unknown) => {
                              failure = error;
                              return undefined;
                          }
                      )
                    : undefined;
                // A sign-in whose token is due cannot be refreshed offline; that is not a lost sign-in.
                if (row.authType === 'oauth' && failure instanceof SecretStoreError && failure.code === 'unavailable') {
                    return {
                        ok: false,
                        error: {
                            code: 'provider_unreachable',
                            message: 'The sign-in could not be renewed. Check your internet connection and try again.',
                        },
                    };
                }
                if (apiKey === undefined) {
                    return {
                        ok: false,
                        error: {
                            code: 'secret_missing',
                            message:
                                row.authType === 'oauth'
                                    ? 'Dozu is no longer signed in for this connection. Sign in again: remove it and add it once more.'
                                    : 'The key for this connection cannot be read on this computer. Edit the connection and enter the key again.',
                        },
                    };
                }
            }
            return toResult(await probe({ id: row.id, kind: row.kind, baseUrl: row.baseUrl ?? undefined, apiKey }));
        },

        /** Validates, tests, stores the key, then saves the row. A row that cannot be saved takes its key back out. */
        async add(input: ConnectionInput): Promise<{ connection: ConnectionView; models: ProviderModel[] }> {
            const provider = findProvider(input.kind);
            if (provider?.auth === 'oauth') return addSignedIn(input, provider);

            const draft = checkDraft(input);
            if (!draft.ok) throw invalidInput(draft.message);
            const label = checkLabel(input.label);
            if (!label.ok) throw invalidInput(label.message);
            const { kind, apiKey } = draft.value;

            const { store } = await storageOf();
            if (apiKey && !store) throw storageUnavailable();

            const probed = await requireProbe(draft.value);

            const id = randomUUID();
            if (apiKey && store) await putSecret(store, id, apiKey);

            const row = await saveRow(
                { id, kind, label: label.value, baseUrl: probed.baseUrl ?? null, authType: apiKey ? 'api-key' : 'none' },
                input.makeDefault === true,
                store
            );
            return { connection: await viewOf(row), models: probed.models };
        },

        /**
         * Renames a connection, or changes its key or address. A new address needs a new key in the same call, so a
         * saved key can never be redirected to another host. A new key is tested before it is stored.
         */
        async update(id: string, input: ConnectionInput): Promise<{ connection: ConnectionView }> {
            const row = await findRow(id);

            let label: string | undefined;
            if (clean(input.label)) {
                const checked = checkLabel(input.label);
                if (!checked.ok) throw invalidInput(checked.message);
                label = checked.value;
            }

            const apiKey = clean(input.apiKey);
            let baseUrl: string | undefined;
            const rawUrl = clean(input.baseUrl);
            if (row.authType === 'oauth' && (apiKey || rawUrl)) {
                throw invalidInput('A sign-in provider takes no key or address.');
            }
            if (rawUrl) {
                const checked = checkBaseUrl(rawUrl);
                if (!checked.ok) throw invalidInput(checked.message);
                baseUrl = checked.value;
            }
            const addressChanged = baseUrl !== undefined && baseUrl !== (row.baseUrl ?? undefined);

            if (addressChanged && row.authType !== 'none' && !apiKey) {
                throw invalidInput(
                    'To change the address, enter the key again too. This keeps a saved key from being sent to a different address.'
                );
            }
            if (!apiKey && !addressChanged && label === undefined) return { connection: await viewOf(row) };

            let nextBaseUrl: string | undefined;
            let store: SecretStore | undefined;
            if (apiKey || addressChanged) {
                const target = addressChanged ? baseUrl : (row.baseUrl ?? undefined);
                const refused = keyTransportProblem(target, apiKey);
                if (refused) throw invalidInput(refused);

                if (apiKey) {
                    store = (await storageOf()).store;
                    if (!store) throw storageUnavailable();
                }

                const probed = await requireProbe({ kind: row.kind, baseUrl: target, apiKey });
                nextBaseUrl = probed.baseUrl !== (row.baseUrl ?? undefined) ? probed.baseUrl : undefined;
                if (apiKey && store) await putSecret(store, row.id, apiKey);
            }

            const updated = await repo.update(row.id, {
                ...(label === undefined ? {} : { label }),
                ...(nextBaseUrl === undefined ? {} : { baseUrl: nextBaseUrl }),
                ...(apiKey ? { authType: 'api-key' as const } : {}),
            });
            if (!updated) throw new NotFoundError('This connection no longer exists.');
            return { connection: await viewOf(updated) };
        },

        /** Makes a connection the default and remembers its model. The Provider is not asked. */
        async select(body: unknown): Promise<{ connection: ConnectionView }> {
            const selection = parseModelSelection(body);
            if (!selection) throw new BadRequest('model must be { connectionId, modelId }');
            const row = UUID.test(selection.connectionId)
                ? await repo.setDefault(selection.connectionId, selection.modelId)
                : undefined;
            if (!row) throw new NotFoundError('This connection no longer exists.');
            return { connection: await viewOf(row) };
        },

        /** Removes the row and its key (a key already gone, or storage down, is no error), then moves the default on. */
        async remove(id: string): Promise<{ ok: true }> {
            const row = await findRow(id);
            await repo.remove(row.id);

            const store = await secretsOf();
            if (store) {
                await store
                    .delete(row.id)
                    .catch(() => logger.warn('A removed connection kept its key in the secret store', { connectionId: row.id }));
            }
            await repo.promoteNextDefault();
            return { ok: true };
        },
    };
}

export type ProviderConnectionService = ReturnType<typeof createProviderConnectionService>;

export const providerConnectionService = createProviderConnectionService({
    repo: providerConnectionRepo,
    getSecrets: getSecretStore,
});
