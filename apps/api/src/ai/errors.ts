import { HTTP_STATUS } from '@/constants/index.constant';
import { AppError } from '@/core/error';

/** The Provider answered, but not with what the schema asks for, even after one repair attempt. */
export class StructuredOutputError extends AppError {
    constructor(
        message: string,
        public readonly rawText: string,
        public readonly issues: string[]
    ) {
        super(message, HTTP_STATUS.INTERNAL_SERVER);
        this.name = 'StructuredOutputError';
    }
}

/** HTTP status when the Provider has no usable answer. Not the Provider's own status: a 401 from it must not look like the Learner's session ended. */
const PROVIDER_FAILED = 502;

/**
 * The Provider refused or failed. `providerStatus` is the HTTP status it gave (429 means rate limited).
 * `statusCode` is what this API answers with: 429 passes through, anything else is a 502.
 */
export class ProviderError extends AppError {
    constructor(
        message: string,
        public readonly providerStatus: number
    ) {
        super(message, providerStatus === HTTP_STATUS.RATE_LIMIT ? HTTP_STATUS.RATE_LIMIT : PROVIDER_FAILED);
        this.name = 'ProviderError';
    }
}

/**
 * The stable reason a streamed generation (`POST /generate/v4/stream`) failed. The web client branches on this, never
 * on the message, which is for the Learner to read and may change.
 */
export const STREAM_ERROR_CODES = [
    'no_provider',
    'signin_required',
    'usage_limit',
    'context_too_long',
    'invalid_output',
    'provider_error',
] as const;
export type StreamErrorCode = (typeof STREAM_ERROR_CODES)[number];

const TAG = Symbol('streamErrorCode');

/** Marks an error with its code and returns it, so a throw site keeps its class and HTTP status. */
export function withStreamErrorCode<E extends Error>(error: E, code: StreamErrorCode): E {
    Object.defineProperty(error, TAG, { value: code, enumerable: false });
    return error;
}

/** The Provider said the prompt does not fit the model. Each Provider words this differently. */
const CONTEXT_TOO_LONG =
    /context[ _-]?(length|window|size|overflow)|prompt is too long|too many (input )?tokens|(input|token) (length|count) exceeds|exceeds? the (maximum|max|available)/i;

/**
 * Turns whatever a streamed generation threw into its code. Anything unknown is `provider_error`.
 *
 * - `no_provider`: no connection, no default or model chosen, or the chosen connection is gone.
 * - `signin_required`: the sign-in or key can no longer be used: expired or unreadable secret, or the Provider answered 401.
 * - `usage_limit`: the Provider answered 429 (rate limit, quota) or 402 (no credit).
 * - `context_too_long`: the content does not fit the model: 413, or a 400/422 that says so.
 * - `invalid_output`: the reply does not match the format of the type, even after repair.
 */
export function streamErrorCodeOf(error: unknown): StreamErrorCode {
    const tagged = (error as { [TAG]?: StreamErrorCode } | null)?.[TAG];
    if (tagged) return tagged;
    if (error instanceof StructuredOutputError) return 'invalid_output';
    if (error instanceof ProviderError) {
        const status = error.providerStatus;
        if (status === 429 || status === 402) return 'usage_limit';
        if (status === 401) return 'signin_required';
        if (status === 413) return 'context_too_long';
        if ((status === 400 || status === 422) && CONTEXT_TOO_LONG.test(error.message)) return 'context_too_long';
    }
    return 'provider_error';
}
