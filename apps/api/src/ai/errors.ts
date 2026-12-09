/** The Provider answered, but not with what the schema asks for, even after one repair attempt. */
export class StructuredOutputError extends Error {
    constructor(
        message: string,
        public readonly rawText: string,
        public readonly issues: string[]
    ) {
        super(message);
        this.name = 'StructuredOutputError';
    }
}

/** The Provider refused or failed. `statusCode` is the HTTP status it gave (429 means rate limited). */
export class ProviderError extends Error {
    constructor(
        message: string,
        public readonly statusCode: number
    ) {
        super(message);
        this.name = 'ProviderError';
    }
}
