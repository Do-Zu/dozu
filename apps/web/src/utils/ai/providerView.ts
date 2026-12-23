/** How the AI Providers page reads a Provider Connection. Pure functions, so the rules are tested on their own. */

const MONOGRAMS = new Map<string, string>([
    ['copilot', 'Co'],
    ['openai', 'Op'],
    ['anthropic', 'An'],
    ['google', 'Gg'],
    ['openrouter', 'Or'],
    ['ollama', 'Ol'],
    ['lm-studio', 'LM'],
    ['llama-cpp', 'll'],
    ['openai-compatible', 'Ot'],
    ['chatgpt', 'Ch'],
]);

/** The two letters that stand for a Provider kind. */
export const getProviderMonogram = (kind: string): string =>
    MONOGRAMS.get(kind) ?? kind.slice(0, 1).toUpperCase() + kind.slice(1, 2).toLowerCase();
