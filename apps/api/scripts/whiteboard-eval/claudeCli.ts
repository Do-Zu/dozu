import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { MockLanguageModelV3 } from 'ai/test';

/**
 * A language model that answers through the installed `claude` command line tool, so the whiteboard evaluation can use
 * the Claude models the developer is already signed in to, with no key anywhere in this repository. It is a
 * development tool: nothing in the app imports it.
 *
 * The AI SDK sees an ordinary model, so the evaluation goes through the same `createLlmClient`, `generate` and `stream`
 * as the app. Each call starts one `claude -p` process with no tools, no settings and no session, in an empty folder,
 * so no project instructions reach the model. Its own system prompt replaces the default one.
 */

const STOP = { unified: 'stop', raw: 'stop' } as const;

/** One request to the model, as the command line tool reports it. */
export interface CliRequest {
    tag: string;
    /** The exact model id the tool reports, such as `claude-sonnet-5-6`. */
    model: string;
    /** Time of the whole process: includes the tool's start-up (about a second or more). */
    wallMs: number;
    /** Time in the API, as the tool reports it. Leaves out start-up, includes the network. */
    apiMs: number;
    /** Wall time until the first words arrived (streamed requests only). */
    firstWordsMs?: number;
    /** Turns inside the tool. A structured reply is one request but the tool counts two turns for it. */
    turns: number;
    inputTokens: number;
    outputTokens: number;
    /** Part of the input that was read from the tool's cache, if it says. */
    cachedInputTokens?: number;
    /** Wall time until the tool's first line of output: its start-up, before the model is asked. */
    startupMs?: number;
    /** Wall time until the model produced its first content (thinking, text or the structured reply). */
    firstContentMs?: number;
    /** Wall time until the first visible words or the first words of the structured reply. */
    firstOutputMs?: number;
    /** Whether the model thought before it answered, how many thinking blocks, and how many characters they hold (a thinking block can come back summarised or empty, so the characters are a lower bound). */
    thinking?: { blocks: number; chars: number; firstMs?: number; lastEndMs?: number };
    /** Characters of the reply the learner or the app reads. */
    outputChars?: number;
    text: string;
    /** Whether the reply was asked for as a JSON Schema. */
    structured: boolean;
}

export interface CliModelOptions {
    /** An empty folder, so no CLAUDE.md or settings are found from it. */
    cwd: string;
    tag: string;
    model?: string;
    onRequest?: (request: CliRequest) => void;
}

/** Counts every process started, across all models of this run, and refuses to start more than `limit`. */
export const budget = { used: 0, limit: Infinity, ledger: undefined as string | undefined };

export class BudgetExceededError extends Error {
    constructor() {
        super(`Stopped: ${budget.limit} requests to the model are used up.`);
        this.name = 'BudgetExceededError';
    }
}

interface Prompt {
    role: string;
    content: unknown;
}

const textOf = (content: unknown): string =>
    typeof content === 'string'
        ? content
        : (content as Array<{ type: string; text?: string }>)
              .filter(part => part.type === 'text')
              .map(part => part.text ?? '')
              .join('');

/** The system prompt, and the conversation as one message (the tool takes one). */
export function flatten(prompt: Prompt[]): { system: string; user: string } {
    const system = prompt.filter(m => m.role === 'system').map(m => textOf(m.content)).join('\n\n');
    const turns = prompt.filter(m => m.role !== 'system').map(m => ({ role: m.role, text: textOf(m.content) }));
    if (turns.length === 1) return { system, user: turns[0].text };

    const transcript = turns.map(turn => `${turn.role === 'assistant' ? 'Assistant (your earlier reply)' : 'User'}:\n${turn.text}`).join('\n\n');
    return { system, user: `${transcript}\n\nReply to the last User message.` };
}

interface Run {
    args: string[];
    stdin: string;
    cwd: string;
    onStdoutLine?: (line: string) => void;
}

function runClaude({ args, stdin, cwd, onStdoutLine }: Run): Promise<{ stdout: string; wallMs: number }> {
    if (budget.used >= budget.limit) throw new BudgetExceededError();
    budget.used++;

    return new Promise((resolve, reject) => {
        const started = Date.now();
        const child = spawn('claude', args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        let pending = '';
        const timer = setTimeout(() => child.kill(), 240_000);

        child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
            stdout += chunk;
            if (!onStdoutLine) return;
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop() ?? '';
            lines.filter(Boolean).forEach(onStdoutLine);
        });
        child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
        child.on('error', error => {
            clearTimeout(timer);
            reject(error);
        });
        child.on('close', code => {
            clearTimeout(timer);
            if (pending && onStdoutLine) onStdoutLine(pending);
            if (code !== 0 && !stdout.trim()) reject(new Error(`claude exited with ${code}: ${stderr.slice(0, 300)}`));
            else resolve({ stdout, wallMs: Date.now() - started });
        });
        child.stdin.end(stdin);
    });
}

const baseArgs = (model: string, system: string) => [
    '-p',
    '--model',
    model,
    '--tools',
    '',
    '--setting-sources',
    '',
    '--no-session-persistence',
    '--system-prompt',
    system,
    // optional: how much the model may think (`low`, `medium`, `high`), to measure what thinking costs. Not set in the normal runs.
    ...(process.env.EVAL_EFFORT ? ['--effort', process.env.EVAL_EFFORT] : []),
];

function note(request: CliRequest) {
    if (budget.ledger) {
        const { text: _text, ...rest } = request;
        appendFileSync(budget.ledger, JSON.stringify({ at: new Date().toISOString(), ...rest }) + '\n');
    }
}

/** Reads the event lines of `--output-format stream-json --include-partial-messages` and keeps the times and sizes. */
function createProbe() {
    const started = Date.now();
    const at = () => Date.now() - started;
    const blocks = new Map<number, { type: string; startedMs: number }>();
    const probe = {
        startupMs: undefined as number | undefined,
        firstContentMs: undefined as number | undefined,
        firstOutputMs: undefined as number | undefined,
        thinking: { blocks: 0, chars: 0, firstMs: undefined as number | undefined, lastEndMs: undefined as number | undefined },
        outputChars: 0,
        streamed: '',
        done: undefined as (JsonResult & { structured_output?: unknown }) | undefined,
        /** Called with each text delta (so the AI SDK stream can pass it on). */
        onText: undefined as ((delta: string) => void) | undefined,
        onLine(line: string) {
            probe.startupMs ??= at();
            let event: any;
            try {
                event = JSON.parse(line);
            } catch {
                return;
            }
            if (event.type === 'result') {
                probe.done = event;
                return;
            }
            if (event.type !== 'stream_event') return;
            const inner = event.event ?? {};
            if (inner.type === 'content_block_start') {
                probe.firstContentMs ??= at();
                const kind = inner.content_block?.type ?? 'unknown';
                blocks.set(inner.index, { type: kind, startedMs: at() });
                if (kind === 'thinking' || kind === 'redacted_thinking') {
                    probe.thinking.blocks++;
                    probe.thinking.firstMs ??= at();
                }
            } else if (inner.type === 'content_block_delta') {
                const delta = inner.delta ?? {};
                if (delta.type === 'thinking_delta') probe.thinking.chars += (delta.thinking ?? '').length;
                if (delta.type === 'text_delta' || delta.type === 'input_json_delta') {
                    probe.firstOutputMs ??= at();
                    const piece: string = delta.text ?? delta.partial_json ?? '';
                    probe.outputChars += piece.length;
                    if (delta.type === 'text_delta') {
                        probe.streamed += piece;
                        probe.onText?.(piece);
                    }
                }
            } else if (inner.type === 'content_block_stop') {
                const block = blocks.get(inner.index);
                if (block && (block.type === 'thinking' || block.type === 'redacted_thinking')) probe.thinking.lastEndMs = at();
            }
        },
    };
    return probe;
}

/** Result of a `--output-format json` run. */
interface JsonResult {
    result?: string;
    structured_output?: unknown;
    is_error?: boolean;
    duration_ms?: number;
    duration_api_ms?: number;
    num_turns?: number;
    usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
    modelUsage?: Record<string, unknown>;
}

const modelIdOf = (result: JsonResult, fallback: string) => Object.keys(result.modelUsage ?? {})[0] ?? fallback;

const inputTokens = (usage: JsonResult['usage']) =>
    (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0);

export function createClaudeCliModel(options: CliModelOptions) {
    const alias = options.model ?? 'sonnet';
    const finish = (request: CliRequest) => {
        note(request);
        options.onRequest?.(request);
    };

    // The test double of the AI SDK is a plain model whose two calls are ours to write.
    return new MockLanguageModelV3({
        provider: 'claude-cli',
        modelId: alias,

        doGenerate: async callOptions => {
            const { system, user } = flatten(callOptions.prompt as unknown as Prompt[]);
            const format = callOptions.responseFormat;
            const schema = format?.type === 'json' && format.schema ? JSON.stringify(format.schema) : undefined;

            // Streamed events instead of one result: the same reply, plus the times and the thinking of the request.
            const args = [...baseArgs(alias, system), '--output-format', 'stream-json', '--verbose', '--include-partial-messages', ...(schema ? ['--json-schema', schema] : [])];
            const probe = createProbe();
            const { wallMs } = await runClaude({ args, stdin: user, cwd: options.cwd, onStdoutLine: probe.onLine });

            const result = probe.done ?? {};
            const text = result.structured_output !== undefined ? JSON.stringify(result.structured_output) : (result.result ?? '');
            finish({
                tag: options.tag,
                model: modelIdOf(result, alias),
                wallMs,
                apiMs: result.duration_api_ms ?? 0,
                turns: result.num_turns ?? 1,
                inputTokens: inputTokens(result.usage),
                outputTokens: result.usage?.output_tokens ?? 0,
                cachedInputTokens: result.usage?.cache_read_input_tokens,
                startupMs: probe.startupMs,
                firstContentMs: probe.firstContentMs,
                firstOutputMs: probe.firstOutputMs,
                thinking: probe.thinking,
                outputChars: probe.outputChars || text.length,
                text,
                structured: Boolean(schema),
            });
            if (result.is_error) throw new Error(`claude reported an error: ${text.slice(0, 300)}`);

            const usage = {
                inputTokens: { total: inputTokens(result.usage), noCache: inputTokens(result.usage), cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: result.usage?.output_tokens ?? 0, text: result.usage?.output_tokens ?? 0, reasoning: undefined },
            };
            return { content: [{ type: 'text' as const, text }], finishReason: STOP, usage, warnings: [] };
        },

        doStream: async callOptions => {
            const { system, user } = flatten(callOptions.prompt as unknown as Prompt[]);
            const args = [...baseArgs(alias, system), '--output-format', 'stream-json', '--verbose', '--include-partial-messages'];
            const probe = createProbe();

            const stream = new ReadableStream({
                async start(controller) {
                    controller.enqueue({ type: 'stream-start', warnings: [] });
                    controller.enqueue({ type: 'text-start', id: 't' });
                    probe.onText = delta => controller.enqueue({ type: 'text-delta', id: 't', delta });

                    try {
                        const { wallMs } = await runClaude({ args, stdin: user, cwd: options.cwd, onStdoutLine: probe.onLine });
                        const result = probe.done ?? {};
                        finish({
                            tag: options.tag,
                            model: modelIdOf(result, alias),
                            wallMs,
                            apiMs: result.duration_api_ms ?? 0,
                            firstWordsMs: probe.firstOutputMs,
                            turns: result.num_turns ?? 1,
                            inputTokens: inputTokens(result.usage),
                            outputTokens: result.usage?.output_tokens ?? 0,
                            cachedInputTokens: result.usage?.cache_read_input_tokens,
                            startupMs: probe.startupMs,
                            firstContentMs: probe.firstContentMs,
                            firstOutputMs: probe.firstOutputMs,
                            thinking: probe.thinking,
                            outputChars: probe.outputChars,
                            text: probe.streamed,
                            structured: false,
                        });
                        if (result.is_error) throw new Error(`claude reported an error: ${(result.result ?? '').slice(0, 300)}`);
                        controller.enqueue({ type: 'text-end', id: 't' });
                        controller.enqueue({
                            type: 'finish',
                            finishReason: STOP,
                            usage: {
                                inputTokens: { total: inputTokens(result.usage), noCache: inputTokens(result.usage), cacheRead: undefined, cacheWrite: undefined },
                                outputTokens: { total: result.usage?.output_tokens ?? 0, text: result.usage?.output_tokens ?? 0, reasoning: undefined },
                            },
                        });
                    } catch (error) {
                        controller.enqueue({ type: 'error', error });
                    }
                    controller.close();
                },
            });
            return { stream };
        },
    });
}
