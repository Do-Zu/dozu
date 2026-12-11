import { isDesktopMode } from '@/config/desktop.config';
import logger from '@/utils/logger';
import type { ProviderConnectionRepo } from '@/repositories/ai/providerConnection.repo';
import { setProviderResolver } from './index';
import { createStaticProviderResolver } from './providerResolver';
import {
    createCachingSecretStore,
    createParentPortSecretStore,
    setSecretStore,
    type ParentPortLike,
    type SecretStore,
} from './secretStore';
import { createStoredProviderResolver } from './storedProviderResolver';
import type { ProviderKind } from './types';

const PROVIDER_KINDS: readonly ProviderKind[] = ['openai', 'anthropic', 'google', 'openrouter', 'openai-compatible'];

const isProviderKind = (value: string): value is ProviderKind => (PROVIDER_KINDS as readonly string[]).includes(value);

export interface InstalledProviderResolver {
    /** `stored`: the Learner's connections. `dev-env`: one connection from DOZU_DEV_AI_*. `none`: the default stays. */
    mode: 'stored' | 'dev-env' | 'none';
    /** Only in `stored` mode. */
    secrets?: SecretStore;
}

/**
 * Chooses where the Local Service gets its Provider connections from (called once at startup, after the database is
 * open):
 * - Desktop App (it has a `parentPort`): the stored connections; their secrets are asked of the main process (ADR 0010).
 * - Otherwise, when DOZU_DEV_AI_KIND is set: one connection a developer points at a runner by hand. The Website
 *   development build has no secret store, so this is how it reaches a Provider.
 * - Otherwise nothing changes.
 */
export function installProviderResolver({
    env,
    parentPort,
    repo,
}: {
    env: Record<string, string | undefined>;
    parentPort: ParentPortLike | undefined;
    repo: ProviderConnectionRepo;
}): InstalledProviderResolver {
    if (isDesktopMode(env) && parentPort) {
        const secrets = createCachingSecretStore(createParentPortSecretStore(parentPort));
        setSecretStore(secrets);
        setProviderResolver(createStoredProviderResolver({ repo, secrets }));
        logger.info('AI providers: using the Learner\'s stored connections');
        return { mode: 'stored', secrets };
    }

    const kind = env.DOZU_DEV_AI_KIND;
    if (kind) {
        const model = env.DOZU_DEV_AI_MODEL;
        if (!isProviderKind(kind) || !model) {
            logger.warn(
                `AI providers: DOZU_DEV_AI_KIND needs one of ${PROVIDER_KINDS.join(', ')} and DOZU_DEV_AI_MODEL; ignoring it`
            );
            return { mode: 'none' };
        }
        setProviderResolver(
            createStaticProviderResolver(
                { id: 'dev', kind, baseUrl: env.DOZU_DEV_AI_BASE_URL || undefined, apiKey: env.DOZU_DEV_AI_KEY || undefined },
                model
            )
        );
        logger.info(`AI providers: developer connection from DOZU_DEV_AI_* (${kind}, model ${model})`);
        return { mode: 'dev-env' };
    }

    return { mode: 'none' };
}
