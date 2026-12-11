import { createLlmClient } from './llmClient';
import { createLegacyDbProviderResolver } from './providerResolver';
import type { ProviderResolver } from './types';

export * from './types';
export * from './errors';
export { createStaticProviderResolver, createLegacyDbProviderResolver } from './providerResolver';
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

/** The client every AI feature uses. Its resolver is the one place to swap when Provider Connections arrive (#79). */
let current: ProviderResolver = createLegacyDbProviderResolver();

/** Where connections come from. The composition root sets this once (#79: the stored Provider Connections). */
export function setProviderResolver(resolver: ProviderResolver): void {
    current = resolver;
}

/** Every connection with its models, for the screen where the Learner chooses a model. */
export function listConnectionModels() {
    return current.listModels();
}

export const llmClient = createLlmClient({
    resolver: { resolve: selection => current.resolve(selection), listModels: () => current.listModels() },
});
