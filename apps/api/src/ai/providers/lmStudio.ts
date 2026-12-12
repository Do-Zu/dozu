import { ProviderError } from '../errors';
import { asList, bearer, dataModels, isRecord, joinUrl, type FetchJson } from './definition';
import { addressOf, createSchemaModel, optional, rootOf, tokenCount, withContextWindow } from './localRunner';
import { openAICompatible } from './openaiCompatibleBase';

/**
 * The context of each loaded model, by the id `/v1/models` gives it. A model that is not loaded has none yet: LM Studio
 * picks it on loading, from settings no API shows.
 */
async function loadedContexts(root: string, headers: Record<string, string>, fetchJson: FetchJson) {
    const contexts = new Map<string, number>();
    const add = (id: unknown, length: unknown): void => {
        const tokens = tokenCount(length);
        if (tokens) contexts.set(String(id), tokens);
    };

    const current = await optional(fetchJson(joinUrl(root, '/api/v1/models'), { headers }));
    if (isRecord(current) && Array.isArray(current.models)) {
        for (const model of current.models.filter(isRecord)) {
            for (const instance of asList(model.loaded_instances).filter(isRecord)) {
                add(instance.id, isRecord(instance.config) ? instance.config.context_length : undefined);
            }
        }
        return contexts;
    }

    // LM Studio before 0.4 has only this one.
    const older = await optional(fetchJson(joinUrl(root, '/api/v0/models'), { headers }));
    for (const model of asList(isRecord(older) ? older.data : undefined).filter(isRecord)) {
        add(model.id, model.loaded_context_length);
    }
    return contexts;
}

/** LM Studio: reports the context of each loaded model, and asks for JSON by schema (it refuses `json_object`). */
export const lmStudio = openAICompatible('lm-studio', {
    createModel: createSchemaModel,
    listModels: async (input, fetchJson) => {
        const address = addressOf(input);
        const headers = bearer(input.apiKey);
        const listed = await fetchJson(joinUrl(address, '/models'), { headers });
        // LM Studio answers 200 with `{ error }` for a path it does not have, so an address typed without /v1 would pass
        // as a server with no models. As the 404 it is, it is asked again at /v1.
        if (!isRecord(listed) || !Array.isArray(listed.data)) {
            throw new ProviderError('The address has no model list', 404);
        }
        const contexts = await loadedContexts(rootOf(address), headers, fetchJson);
        return dataModels(listed).map(model => withContextWindow(model, contexts.get(model.id)));
    },
    capabilities: () => ({ structured: 'schema' }),
});
