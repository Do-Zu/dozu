import { streamErrorCodeOf } from './errors';
import { createLlmClient } from './llmClient';
import { createEmptyProviderResolver } from './providerResolver';
import type { ProviderResolver } from './types';

export * from './types';
export * from './errors';
export { createEmptyProviderResolver, createStaticProviderResolver } from './providerResolver';
export { parseModelSelection } from './modelSelection';
export { listProviderModels } from './providerModels';
export { createStoredProviderResolver, type StoredProviderResolver } from './storedProviderResolver';
export {
    createCachingSecretStore,
    createParentPortSecretStore,
    createUnavailableSecretStore,
    getSecretStore,
    SecretStoreError,
    type SecretStore,
} from './secretStore';
export { createLlmClient, type LlmClient, type GenerateRequest } from './llmClient';

/**
 * The client every AI feature uses. Its resolver is the one place connections come from. It has none until
 * `installProviderResolver` sets the stored ones (or a developer's DOZU_DEV_AI_* connection) at startup.
 */
let current: ProviderResolver = createEmptyProviderResolver();

/** Where connections come from. `installProviderResolver` sets this once at startup (the stored Provider Connections). */
export function setProviderResolver(resolver: ProviderResolver): void {
    current = resolver;
}

/** Every connection with its models, for the screen where the Learner chooses a model. */
export function listConnectionModels() {
    return current.listModels();
}

/** Whether a default Provider and model are set up to answer with. Asks no Provider. */
export function hasDefaultModel(): Promise<boolean> {
    return current.resolve().then(
        () => true,
        (error: unknown) => streamErrorCodeOf(error) !== 'no_provider'
    );
}

export const llmClient = createLlmClient({
    resolver: { resolve: selection => current.resolve(selection), listModels: () => current.listModels() },
});
