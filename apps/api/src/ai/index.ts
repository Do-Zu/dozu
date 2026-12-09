import { createLlmClient } from './llmClient';
import { createLegacyDbProviderResolver } from './providerResolver';

export * from './types';
export * from './errors';
export { createLlmClient, type LlmClient, type GenerateRequest } from './llmClient';

/** The client every AI feature uses. Its resolver is the one place to swap when Provider Connections arrive (#79). */
export const llmClient = createLlmClient({ resolver: createLegacyDbProviderResolver() });
