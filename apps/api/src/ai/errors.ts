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
