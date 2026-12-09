import { MockLanguageModelV3, simulateReadableStream } from 'ai/test';

const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
};
const stop = { unified: 'stop', raw: 'stop' } as const;

export interface FakeModelScript {
    /** One entry per non-streaming call, in order. The last one repeats. An Error is thrown instead of returned. */
    replies?: Array<string | Error>;
    /** Text deltas of a streaming call. */
    stream?: string[];
    /** A streaming call fails with this after its deltas. */
    streamError?: Error;
}

/** A language model that answers from a script, so no test needs a real key or network. */
export function fakeModel(script: FakeModelScript = {}) {
    let call = 0;
    return new MockLanguageModelV3({
        doGenerate: async () => {
            const replies = script.replies ?? [''];
            const reply = replies[Math.min(call++, replies.length - 1)];
            if (reply instanceof Error) throw reply;
            return { content: [{ type: 'text', text: reply }], finishReason: stop, usage, warnings: [] };
        },
        doStream: async () => ({
            stream: simulateReadableStream({
                chunks: [
                    { type: 'stream-start', warnings: [] },
                    { type: 'text-start', id: 't' },
                    ...(script.stream ?? []).map(delta => ({ type: 'text-delta' as const, id: 't', delta })),
                    { type: 'text-end', id: 't' },
                    ...(script.streamError
                        ? [{ type: 'error' as const, error: script.streamError }]
                        : [{ type: 'finish' as const, finishReason: stop, usage }]),
                ],
                chunkDelayInMs: null,
                initialDelayInMs: null,
            }),
        }),
    });
}
