import { ServiceUnavailable } from '@/core/error';
import type { ProviderDefinition } from './definition';

/**
 * A Provider whose place is reserved but not built. The Learner never sees it: the web offers a sign-in Provider only
 * when the Desktop App has a sign-in for it (apps/desktop/src/signin).
 */
export function notImplementedSignInProvider(kind: string, name: string): ProviderDefinition {
    const refuse = async (): Promise<never> => {
        throw new ServiceUnavailable(`${name} is not available in this version of Dozu`);
    };
    return { kind, auth: 'oauth', createModel: refuse, listModels: refuse, capabilities: () => ({ structured: 'prompt' }) };
}
