import { AxiosError } from 'axios';

/** The text the Local Service answers with when a generate request has no Provider to use. */
export const NO_PROVIDER_MESSAGE = 'No AI provider is set up';

/** True when an error message (a string, an Error or an SSE packet message) says no Provider is set up. */
export const isNoProviderMessage = (message: unknown): boolean => {
    if (typeof message === 'string') return message.includes(NO_PROVIDER_MESSAGE);
    if (message instanceof Error) return message.message.includes(NO_PROVIDER_MESSAGE);
    return false;
};

export const SECRET_STORAGE_UNAVAILABLE_CODE = 'SECRET_STORAGE_UNAVAILABLE';

export interface ProviderRequestError {
    message: string;
    /** HTTP status, when the Local Service answered. */
    status?: number;
    /** e.g. provider_rejected_key, provider_unreachable, not_openai_compatible. */
    errorCode?: string;
    secretStorageUnavailable: boolean;
}

/**
 * Reads what the Local Service said about a failed request (422 with a human-readable message and maybe errorCode,
 * 503 SECRET_STORAGE_UNAVAILABLE). Never reads the request body, so a key cannot leak into the result.
 */
export const readProviderRequestError = (error: unknown, fallbackMessage: string): ProviderRequestError => {
    if (error instanceof AxiosError && error.response) {
        const body = error.response.data as { message?: unknown; errorCode?: unknown; code?: unknown } | undefined;
        const errorCode = typeof body?.errorCode === 'string' ? body.errorCode : undefined;
        const code = typeof body?.code === 'string' ? body.code : undefined;
        const secretStorageUnavailable =
            error.response.status === 503 &&
            (code === SECRET_STORAGE_UNAVAILABLE_CODE || errorCode === SECRET_STORAGE_UNAVAILABLE_CODE);

        return {
            message: typeof body?.message === 'string' && body.message ? body.message : fallbackMessage,
            status: error.response.status,
            errorCode: errorCode ?? code,
            secretStorageUnavailable,
        };
    }

    return { message: fallbackMessage, secretStorageUnavailable: false };
};
