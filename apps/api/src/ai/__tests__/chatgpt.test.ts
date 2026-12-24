/* eslint-disable no-undef */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createLlmClient } from '../llmClient';
import { ProviderError, streamErrorCodeOf } from '../errors';
import { listProviderModels } from '../providerModels';
import { createChatGptProvider, MANAGE_USAGE_URL } from '../providers/chatgpt';
import type { ProviderResolver } from '../types';

const TOKEN = 'access-token-never-shown';
const cards = [{ q: 'What is X?', a: 'Y', type: 'term' }];

interface Reply {
    status?: number;
    /** A JSON answer instead of a stream. */
    json?: unknown;
    /** Server-sent events, sent as they are. The route may leave out Content-Type, so none is set. */
    events?: Array<Record<string, unknown>>;
    location?: string;
    /** Leave the stream open and send nothing more. */
    hang?: boolean;
}

interface Seen {
    url: string;
    authorization?: string;
    body: Record<string, any>;
}

let server: http.Server;
let baseUrl: string;
let seen: Seen[];
let replies: Reply[];

beforeAll(async () => {
    server = http.createServer((req, res) => {
        let raw = '';
        req.on('data', chunk => (raw += chunk));
        req.on('end', () => {
            seen.push({ url: req.url!, authorization: req.headers.authorization, body: raw ? JSON.parse(raw) : {} });
            const reply = replies.length > 1 ? replies.shift()! : replies[0];
            res.statusCode = reply.status ?? 200;
            if (reply.location) res.setHeader('location', reply.location);
            if (reply.json !== undefined) {
                res.setHeader('content-type', 'application/json');
                return res.end(JSON.stringify(reply.json));
            }
            for (const event of reply.events ?? []) res.write(`data: ${JSON.stringify(event)}\n\n`);
            if (!reply.hang) res.end();
        });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => {
    server.closeAllConnections();
    server.close();
});

beforeEach(() => {
    seen = [];
    replies = [];
});

const created = { type: 'response.created', response: { id: 'resp_1', created_at: 1, model: 'gpt-test' } };
const usage = { input_tokens: 3, output_tokens: 5 };

const deltas = (...parts: string[]) => [
    created,
    { type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'msg_1' } },
    ...parts.map(delta => ({ type: 'response.output_text.delta', item_id: 'msg_1', delta })),
];

const completed = (...parts: string[]) => ({
    events: [
        ...deltas(...parts),
        { type: 'response.output_item.done', output_index: 0, item: { type: 'message', id: 'msg_1' } },
        { type: 'response.completed', response: { usage } },
    ],
});

const failed = (code: string, ...parts: string[]) => ({
    events: [
        ...(parts.length ? deltas(...parts) : [created]),
        {
            type: 'response.failed',
            sequence_number: 9,
            response: { error: { code, message: `echoed ${TOKEN}` } },
        },
    ],
});

function setup(maxRetries = 0) {
    const provider = createChatGptProvider({ baseUrl });
    const resolver: ProviderResolver = {
        listModels: async () => [],
        resolve: async () => ({
            model: await provider.createModel({ connectionId: 'c1', apiKey: TOKEN }, 'gpt-test'),
            capabilities: provider.capabilities('gpt-test'),
            selection: { connectionId: 'c1', modelId: 'gpt-test' },
        }),
    };
    return createLlmClient({ resolver, maxRetries });
}

async function read(stream: AsyncIterable<string>, into: string[] = []) {
    for await (const part of stream) into.push(part);
    return into;
}

const failureOf = async (promise: Promise<unknown>): Promise<ProviderError> => {
    const error = await promise.then(
        () => {
            throw new Error('expected a failure');
        },
        (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(ProviderError);
    expect(JSON.stringify([(error as Error).message, (error as Error).stack, error])).not.toContain(TOKEN);
    return error as ProviderError;
};

describe('ChatGPT request', () => {
    it('streams, stores nothing, sends the system prompt as instructions and no sampling or reply cap', async () => {
        replies = [completed('<p>Plants</p>')];

        const result = await setup().generate('SHORT_SUMMARY', 'summarise', {
            temperature: 0.4,
            topP: 0.9,
            maxOutputTokens: 100,
        });

        expect(result.data).toBe('<p>Plants</p>');
        expect(seen).toHaveLength(1);
        const [{ url, authorization, body }] = seen;
        expect(url).toBe('/v1/responses');
        expect(authorization).toBe(`Bearer ${TOKEN}`);
        expect(body).toMatchObject({ model: 'gpt-test', stream: true, store: false });
        expect(body.instructions).toContain('educational content');
        expect(body.input).toEqual([{ role: 'user', content: [{ type: 'input_text', text: 'summarise' }] }]);
        for (const field of ['temperature', 'top_p', 'max_output_tokens', 'previous_response_id', 'user']) {
            expect(body).not.toHaveProperty(field);
        }
    });

    it('asks for JSON in the prompt alone, and repairs a bad reply by sending the whole conversation again', async () => {
        replies = [completed('not json'), completed(JSON.stringify(cards))];

        const result = await setup().generate('FLASH_CARD', 'make cards');

        expect(result.data).toEqual(cards);
        expect(seen[0].body).not.toHaveProperty('text');
        const { input } = seen[1].body;
        expect(input.map((item: { role: string }) => item.role)).toEqual(['user', 'assistant', 'user']);
        expect(JSON.stringify(input)).not.toContain('item_reference');
    });

    it('yields the reply as it is written', async () => {
        replies = [completed('[{"q":"What is X?",', '"a":"Y","type":"term"}]')];

        expect(await read(setup().stream('FLASH_CARD', 'make cards'))).toHaveLength(2);
    });

    it('does not follow a redirect with the token', async () => {
        replies = [{ status: 307, location: `${baseUrl}/elsewhere` }, completed('followed')];

        await failureOf(setup().generate('SHORT_SUMMARY', 'summarise'));

        expect(seen).toHaveLength(1);
    });

    it('needs a token, and never falls back to one from the environment', async () => {
        await expect(async () =>
            createChatGptProvider().createModel({ connectionId: 'c1' }, 'gpt-test')
        ).rejects.toThrow(/not signed in/);
    });
});

describe('ChatGPT errors', () => {
    const limit = 'subscription_sharing_usage_limit_exceeded';

    it('reports the usage limit with where to manage it, and does not retry', async () => {
        replies = [{ status: 429, json: { error: { code: limit, message: `echoed ${TOKEN}` } } }];

        const error = await failureOf(setup(2).generate('SHORT_SUMMARY', 'summarise'));

        expect(error.statusCode).toBe(429);
        expect(error.message).toContain('usage limit');
        expect(error.message).toContain(MANAGE_USAGE_URL);
        expect(seen).toHaveLength(1);
    });

    it('reports an ineligible plan, under either spelling of the code', async () => {
        replies = [
            { status: 403, json: { error: { code: 'subscription_sharing_v2_user_not_eligible', message: 'no' } } },
        ];

        const error = await failureOf(setup().generate('SHORT_SUMMARY', 'summarise'));

        expect(error.providerStatus).toBe(403);
        expect(error.message).toContain('plan');
    });

    it('reads the answer given before a stream opens, which has no error code', async () => {
        replies = [{ status: 401, json: { detail: `token ${TOKEN} rejected` } }];

        const error = await failureOf(setup().generate('SHORT_SUMMARY', 'summarise'));

        expect(error.providerStatus).toBe(401);
        expect(error.message).toContain('sign in again');
    });

    it.each([
        ['chatpass_v2_scope_not_authorized', 'signin_required'],
        ['subscription_sharing_invalid_user', 'signin_required'],
        ['subscription_sharing_usage_limit_exceeded', 'usage_limit'],
        ['rate_limit_exceeded', 'usage_limit'],
        ['context_length_exceeded', 'context_too_long'],
        ['subscription_sharing_user_not_eligible', 'provider_error'],
    ])('gives %s in a started stream the code %s', async (code, expected) => {
        replies = [failed(code, 'half')];

        const error = await (async () => {
            const reply = setup().stream('SHORT_SUMMARY', 'summarise');
            while (!(await reply.next()).done);
        })().catch(e => e);

        expect(streamErrorCodeOf(error)).toBe(expected);
        expect(error.message).not.toContain(TOKEN);
    });

    it('retries a temporary failure', async () => {
        replies = [
            { status: 503, json: { error: { code: 'subscription_sharing_usage_unavailable', message: 'x' } } },
            completed('ok'),
        ];

        expect((await setup(1).generate('SHORT_SUMMARY', 'summarise')).data).toBe('ok');
        expect(seen).toHaveLength(2);
    }, 15_000);

    it.each([
        ['before any text', failed(limit)],
        ['part way through', failed(limit, 'half')],
    ])('maps a reply that fails %s', async (_when, reply) => {
        replies = [reply];

        expect((await failureOf(setup().generate('SHORT_SUMMARY', 'summarise'))).statusCode).toBe(429);
        expect((await failureOf(read(setup().stream('SHORT_SUMMARY', 'summarise')))).statusCode).toBe(429);
    });

    it.each([
        ['ends without completing', { events: deltas('half') }],
        [
            'is incomplete',
            {
                events: [
                    ...deltas('half'),
                    {
                        type: 'response.incomplete',
                        response: { incomplete_details: { reason: 'max_output_tokens' }, usage },
                    },
                ],
            },
        ],
    ])('does not accept a reply that %s', async (_how, reply) => {
        replies = [reply];

        expect((await failureOf(setup().generate('SHORT_SUMMARY', 'summarise'))).message).toContain('before finishing');
        const parts: string[] = [];
        await failureOf(read(setup().stream('SHORT_SUMMARY', 'summarise'), parts));
        expect(parts).toEqual(['half']);
    });

    it('stops quietly when the Learner cancels', async () => {
        replies = [{ events: deltas('half'), hang: true }];
        const abort = new AbortController();
        const parts: string[] = [];

        for await (const part of setup().stream('SHORT_SUMMARY', 'summarise', { abortSignal: abort.signal })) {
            parts.push(part);
            abort.abort();
        }

        expect(parts).toEqual(['half']);
    });
});

describe('ChatGPT models', () => {
    const list = () =>
        listProviderModels(
            // the address a connection carries is never used; only the definition's is
            { id: 'c1', kind: 'chatgpt', apiKey: TOKEN },
            (async (_url: string, init: RequestInit) => fetch(`${baseUrl}/models`, init)) as never
        );

    it('keeps the models meant to be listed, by their display names', async () => {
        const provider = createChatGptProvider({ baseUrl });
        replies = [
            {
                json: {
                    models: [
                        { slug: 'gpt-a', display_name: 'GPT A', visibility: 'list' },
                        { slug: 'gpt-hidden', visibility: 'hide' },
                        { slug: 'gpt-b', visibility: 'list' },
                    ],
                },
            },
        ];

        const models = await provider.listModels(
            { connectionId: 'c1', baseUrl: 'http://elsewhere', apiKey: TOKEN },
            (url, init) => fetch(url, init).then(response => response.json())
        );

        expect(models).toEqual([{ id: 'gpt-a', label: 'GPT A' }, { id: 'gpt-b' }]);
        expect(seen[0]).toMatchObject({ url: '/v1/models', authorization: `Bearer ${TOKEN}` });
    });

    it('says to sign in again when the token is refused', async () => {
        replies = [{ status: 401, json: { detail: 'no' } }];

        const error = await failureOf(list());

        expect(error.message).toContain('sign in again');
    });
});
