import { bearer, dataModels, isRecord, asList, joinUrl } from './definition';
import { addressOf, createSchemaModel, optional, rootOf, tokenCount, withContextWindow } from './localRunner';
import { openAICompatible } from './openaiCompatibleBase';

/** A model that runs on Ollama's servers, reached through the local one (`name:cloud`, `name:tag-cloud`). */
const CLOUD = /[:-]cloud$/;

/**
 * The context Ollama gives a model nobody set a size for, on a machine with under 24 GiB of video memory (more gets
 * 32k or 256k). No API says which applies before the model is loaded, so this is what can be promised.
 */
const SMALLEST_DEFAULT_CONTEXT = 4096;

/** `/api/ps`: the context each loaded model has, by name. */
function loadedContexts(body: unknown): Map<string, number> {
    const contexts = new Map<string, number>();
    for (const model of asList(isRecord(body) ? body.models : undefined).filter(isRecord)) {
        const length = tokenCount(model.context_length);
        if (length) contexts.set(String(model.model ?? model.name), length);
    }
    return contexts;
}

/** The most the model was trained for, from `/api/show`. */
function trainedContext(shown: Record<string, unknown>): number | undefined {
    const info = isRecord(shown.model_info) ? shown.model_info : {};
    const key = Object.keys(info).find(name => /^[^.]+\.context_length$/.test(name));
    return key ? tokenCount(info[key]) : undefined;
}

/** A `num_ctx` set in the model's Modelfile. `parameters` is text, one `name   value` per line. */
function modelfileContext(shown: Record<string, unknown>): number | undefined {
    const set = typeof shown.parameters === 'string' ? shown.parameters.match(/^num_ctx\s+(\d+)/m) : null;
    return set ? tokenCount(Number(set[1])) : undefined;
}

/**
 * The context Ollama will use for a chat request that names no size (the OpenAI API cannot). Ollama cuts a longer prompt
 * silently, so where the size is not certain this says less rather than more.
 */
function contextWindowOf(modelId: string, shown: unknown, loaded: number | undefined): number | undefined {
    if (!isRecord(shown)) return loaded;

    const trained = trainedContext(shown);
    // Cloud models run with all they were trained for.
    if (shown.remote_model || CLOUD.test(modelId)) return trained;

    const set = modelfileContext(shown);
    // With a Modelfile size Ollama reloads to it, whatever the model was loaded with.
    const used = set ? Math.min(set, loaded ?? set) : (loaded ?? SMALLEST_DEFAULT_CONTEXT);
    return trained ? Math.min(used, trained) : used;
}

/** Ollama: reports the context each model gets, and asks for JSON by schema. */
export const ollama = openAICompatible('ollama', {
    createModel: createSchemaModel,
    listModels: async (input, fetchJson) => {
        const address = addressOf(input);
        const headers = bearer(input.apiKey);
        const models = dataModels(await fetchJson(joinUrl(address, '/models'), { headers }));
        const root = rootOf(address);
        const loaded = loadedContexts(await optional(fetchJson(joinUrl(root, '/api/ps'), { headers })));

        return Promise.all(
            models.map(async model => {
                const shown = await optional(
                    fetchJson(joinUrl(root, '/api/show'), {
                        method: 'POST',
                        headers: { ...headers, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ model: model.id }),
                    })
                );
                return withContextWindow(model, contextWindowOf(model.id, shown, loaded.get(model.id)));
            })
        );
    },
    // Ollama's cloud does not enforce a schema.
    capabilities: modelId => ({ structured: modelId && CLOUD.test(modelId) ? 'prompt' : 'schema' }),
});
