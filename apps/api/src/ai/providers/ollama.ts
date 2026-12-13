import { openAICompatible } from './openaiCompatibleBase';

/** Ollama. Behaviour of its own (context size, pulled models) belongs in this file. */
export const ollama = openAICompatible('ollama');
