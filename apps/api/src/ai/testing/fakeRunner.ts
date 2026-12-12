import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RunnerRequest {
    method: string;
    path: string;
    headers: IncomingHttpHeaders;
    /** The parsed JSON body. A test reads only these. */
    body?: { model?: string; messages?: unknown; response_format?: unknown };
}

/** What a route answers: a JSON body, `[status, body]`, or a function of the request that returns either. */
export type RunnerRoute = unknown | ((request: RunnerRequest) => unknown);

/** One OpenAI chat reply with this text. */
export const chatReply = (content: string) => ({
    id: 'chat-1',
    object: 'chat.completion',
    created: 0,
    model: 'fake',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
});

/**
 * A runner on a real loopback port. Routes are keyed `"GET /v1/models"`; anything else answers 404. It records what it
 * was asked, so a test reads the request a Provider really sent.
 */
export async function fakeRunner(routes: Record<string, RunnerRoute>) {
    const requests: RunnerRequest[] = [];
    const server = createServer((incoming, response) => {
        const chunks: Buffer[] = [];
        incoming.on('data', chunk => chunks.push(chunk));
        incoming.on('end', () => {
            const text = Buffer.concat(chunks).toString();
            const request = {
                method: incoming.method ?? 'GET',
                path: incoming.url ?? '/',
                headers: incoming.headers,
                body: text ? JSON.parse(text) : undefined,
            };
            requests.push(request);

            const route = routes[`${request.method} ${request.path}`];
            const answer = typeof route === 'function' ? route(request) : route;
            const [status, body] = Array.isArray(answer) ? answer : [answer === undefined ? 404 : 200, answer ?? {}];
            response.writeHead(status, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify(body));
        });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    return {
        url,
        requests,
        close: () =>
            new Promise<void>(resolve => {
                server.closeAllConnections();
                server.close(() => resolve());
            }),
    };
}
