import { anthropic } from './anthropic';
import { chatgpt } from './chatgpt';
import { copilot } from './copilot';
import { google } from './google';
import { llamaCpp } from './llamaCpp';
import { lmStudio } from './lmStudio';
import { ollama } from './ollama';
import { openai } from './openai';
import { openaiCompatible } from './openaiCompatible';
import { openrouter } from './openrouter';
import type { ProviderPreset } from './types';

export * from './types';

/** Every Provider Settings can show, in the order it shows them. One line per Provider. */
export const PROVIDER_PRESETS: readonly ProviderPreset[] = Object.freeze([
    chatgpt,
    copilot,
    openai,
    anthropic,
    google,
    openrouter,
    ollama,
    lmStudio,
    llamaCpp,
    openaiCompatible,
]);
