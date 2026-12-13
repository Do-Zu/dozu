import { BadRequest } from '@/core/error';
import { anthropic } from './anthropic';
import { chatgpt } from './chatgpt';
import { copilot } from './copilot';
import type { ProviderDefinition } from './definition';
import { google } from './google';
import { llamaCpp } from './llamaCpp';
import { lmStudio } from './lmStudio';
import { ollama } from './ollama';
import { openai } from './openai';
import { openaiCompatible } from './openaiCompatible';
import { openrouter } from './openrouter';

export * from './definition';

/** Every Provider the Local Service knows. One line per Provider. */
export const PROVIDERS: readonly ProviderDefinition[] = [
    openai,
    anthropic,
    google,
    openrouter,
    ollama,
    lmStudio,
    llamaCpp,
    openaiCompatible,
    chatgpt,
    copilot,
];

const byKind = new Map(PROVIDERS.map(provider => [provider.kind, provider]));

export const findProvider = (kind: unknown): ProviderDefinition | undefined =>
    typeof kind === 'string' ? byKind.get(kind) : undefined;

/** The definition of a connection's kind. A stored row from a newer Dozu can name a kind this one does not have. */
export function providerFor(kind: string): ProviderDefinition {
    const provider = byKind.get(kind);
    if (!provider) throw new BadRequest(`This version of Dozu does not support the "${kind}" provider`);
    return provider;
}
