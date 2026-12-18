/* eslint-disable no-undef */
import { AppError } from '@/core/error';
import { BadRequest, Conflict, ServiceUnavailable } from '@/core/error';
import { ProviderError, StructuredOutputError, streamErrorCodeOf, withStreamErrorCode } from '../errors';

describe('AI errors are AppErrors', () => {
    it('a StructuredOutputError answers 500 and keeps the raw reply and the issues', () => {
        const error = new StructuredOutputError('bad shape', '{"a":1}', ['q is required']);

        expect(error).toBeInstanceOf(AppError);
        expect(error).toMatchObject({ statusCode: 500, name: 'StructuredOutputError', rawText: '{"a":1}', issues: ['q is required'] });
    });

    it.each([
        [429, 429],
        [401, 502],
        [500, 502],
    ])('a ProviderError with provider status %i answers %i and keeps the provider status', (providerStatus, statusCode) => {
        const error = new ProviderError('nope', providerStatus);

        expect(error).toBeInstanceOf(AppError);
        expect(error).toMatchObject({ statusCode, providerStatus, name: 'ProviderError' });
    });
});

describe('streamErrorCodeOf: the stable code of a failed stream', () => {
    it.each([
        ['a Provider that answered 429', new ProviderError('Rate limit reached', 429), 'usage_limit'],
        ['a Provider that answered 402', new ProviderError('Insufficient credits', 402), 'usage_limit'],
        ['a Provider that answered 401', new ProviderError('Invalid API key', 401), 'signin_required'],
        ['a Provider that answered 413', new ProviderError('Payload too large', 413), 'context_too_long'],
        ['an OpenAI context error', new ProviderError("This model's maximum context length is 8192 tokens", 400), 'context_too_long'],
        ['an Anthropic context error', new ProviderError('prompt is too long: 250000 tokens > 200000 maximum', 400), 'context_too_long'],
        ['a llama.cpp context error', new ProviderError('the request exceeds the available context size', 400), 'context_too_long'],
        ['a 400 that is not about the context', new ProviderError('Unknown parameter: foo', 400), 'provider_error'],
        ['a 500 that mentions the context', new ProviderError('context length', 500), 'provider_error'],
        ['a Provider that is down', new ProviderError('Could not reach the provider', 502), 'provider_error'],
        ['a reply in the wrong format', new StructuredOutputError('bad shape', 'x', []), 'invalid_output'],
        ['an unknown error', new Error('boom'), 'provider_error'],
        ['something that is not an error', 'boom', 'provider_error'],
        ['nothing', undefined, 'provider_error'],
    ])('%s is %s', (_name, error, code) => {
        expect(streamErrorCodeOf(error)).toBe(code);
    });

    it('takes the code an error was marked with, and keeps its class and status', () => {
        const error = withStreamErrorCode(new Conflict('Choose a default AI provider in Settings'), 'no_provider');

        expect(streamErrorCodeOf(error)).toBe('no_provider');
        expect(error).toMatchObject({ statusCode: 409, name: 'Conflict' });
        expect(streamErrorCodeOf(new BadRequest('x'))).toBe('provider_error');
        expect(streamErrorCodeOf(new ServiceUnavailable('x'))).toBe('provider_error');
    });
});
