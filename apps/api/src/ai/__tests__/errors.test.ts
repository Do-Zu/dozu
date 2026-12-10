import { AppError } from '@/core/error';
import { ProviderError, StructuredOutputError } from '../errors';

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
