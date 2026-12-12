import { asList, bearer, dataModels, isRecord, joinUrl } from './definition';
import { addressOf, createSchemaModel, optional, rootOf, tokenCount, withContextWindow } from './localRunner';
import { openAICompatible } from './openaiCompatibleBase';

/**
 * llama.cpp's llama-server, whose `--json-schema` grammars work through `response_format`. The context of a request is
 * the size of one slot, which the model list gives as `meta.n_ctx`; a longer prompt is refused.
 */
export const llamaCpp = openAICompatible('llama-cpp', {
    createModel: createSchemaModel,
    listModels: async (input, fetchJson) => {
        const address = addressOf(input);
        const headers = bearer(input.apiKey);
        const listed = await fetchJson(joinUrl(address, '/models'), { headers });
        const entries = asList(isRecord(listed) ? listed.data : undefined).filter(isRecord);
        const contexts = new Map(
            entries.map(entry => [String(entry.id), tokenCount(isRecord(entry.meta) ? entry.meta.n_ctx : undefined)])
        );
        const models = dataModels(listed);

        // An older server says the size only in /props. A router (its entries have a `status`) has one size per model
        // and only for those it has loaded, which are in the list already.
        const [only] = entries;
        if (entries.length === 1 && !only.status && !contexts.get(String(only.id))) {
            const props = await optional(fetchJson(joinUrl(rootOf(address), '/props'), { headers }));
            const settings = isRecord(props) ? props.default_generation_settings : undefined;
            contexts.set(String(only.id), tokenCount(isRecord(settings) ? settings.n_ctx : undefined));
        }

        return models.map(model => withContextWindow(model, contexts.get(model.id)));
    },
    capabilities: () => ({ structured: 'schema' }),
});
