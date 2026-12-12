import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { isNoProviderMessage, readProviderRequestError } from '../providerErrors';

const axiosFailure = (status: number, data: unknown) =>
    new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
        status,
        statusText: '',
        data,
        headers: {},
        config: { headers: new AxiosHeaders() },
    });

describe('isNoProviderMessage', () => {
    it('matches the Local Service message, also inside a longer text', () => {
        expect(isNoProviderMessage('No AI provider is set up yet')).toBe(true);
        expect(isNoProviderMessage('Error: No AI provider is set up yet. Open Settings.')).toBe(true);
        expect(isNoProviderMessage(new Error('No AI provider is set up yet'))).toBe(true);
    });

    it('ignores other messages and non-text values', () => {
        expect(isNoProviderMessage('Rate limit exceeded')).toBe(false);
        expect(isNoProviderMessage(undefined)).toBe(false);
        expect(isNoProviderMessage(null)).toBe(false);
        expect(isNoProviderMessage({ message: 'No AI provider is set up yet' })).toBe(false);
    });
});

describe('readProviderRequestError', () => {
    it('reads the message and errorCode of a 422', () => {
        const error = readProviderRequestError(
            axiosFailure(422, { message: 'The provider rejected the key.', errorCode: 'provider_rejected_key' }),
            'fallback',
        );

        expect(error).toEqual({
            message: 'The provider rejected the key.',
            status: 422,
            errorCode: 'provider_rejected_key',
            secretStorageUnavailable: false,
        });
    });

    it('recognises a 503 SECRET_STORAGE_UNAVAILABLE', () => {
        const error = readProviderRequestError(
            axiosFailure(503, { message: 'Cannot encrypt', errorCode: 'SECRET_STORAGE_UNAVAILABLE' }),
            'fallback',
        );

        expect(error.secretStorageUnavailable).toBe(true);
    });

    it('uses the fallback when there is no response body message', () => {
        expect(readProviderRequestError(axiosFailure(500, {}), 'fallback').message).toBe('fallback');
        expect(readProviderRequestError(new Error('boom'), 'fallback')).toEqual({
            message: 'fallback',
            secretStorageUnavailable: false,
        });
    });
});
