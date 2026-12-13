import { openAICompatible } from './openaiCompatibleBase';

/** llama.cpp's llama-server. Behaviour of its own (context size, grammars) belongs in this file. */
export const llamaCpp = openAICompatible('llama-cpp');
