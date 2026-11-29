import axios from 'axios';
import { generateConfig } from '@/config/generate.config';
import { ServiceUnavailable } from '@/core/error';

type DesktopEmbeddingPath = '/pdf/page/embedding' | '/single/text/embedding' | '/youtube/segments/embedding';

export const requestDesktopEmbedding = async (
    endpoint: DesktopEmbeddingPath,
    payload: Record<string, unknown>,
): Promise<unknown> => {
    const baseUrl = process.env.EMBEDDING_API_URL?.replace(/\/$/, '');
    const port = baseUrl && /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(baseUrl)?.[1];
    const token = process.env.DOZU_EMBEDDING_TOKEN;

    if (!port || Number(port) > 65535 || baseUrl !== `http://127.0.0.1:${port}`
        || !token || !/^[\x21-\x7e]{32,}$/.test(token) || token.trim() !== token) {
        throw new ServiceUnavailable('Local embedding is unavailable');
    }

    const response = await axios.post<unknown>(`${baseUrl}${endpoint}`, payload, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: generateConfig.processingTimeoutMs,
        proxy: false,
        maxRedirects: 0,
    }).catch(() => {
        throw new ServiceUnavailable('Local embedding request failed');
    });

    return response.data;
};
