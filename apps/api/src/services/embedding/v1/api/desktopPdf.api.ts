import axios from 'axios';
import { generateConfig } from '@/config/generate.config';
import { ServiceUnavailable } from '@/core/error';

export const requestDesktopPdfEmbedding = async (filePath: string): Promise<unknown> => {
    const baseUrl = process.env.EMBEDDING_API_URL?.replace(/\/$/, '');
    const port = baseUrl && /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(baseUrl)?.[1];
    const token = process.env.DOZU_EMBEDDING_TOKEN;

    if (!port || Number(port) > 65535 || baseUrl !== `http://127.0.0.1:${port}`
        || !token || !/^[\x21-\x7e]{32,}$/.test(token) || token.trim() !== token) {
        throw new ServiceUnavailable('Local PDF embedding is unavailable');
    }

    const response = await axios.post<unknown>(`${baseUrl}/pdf/page/embedding`, { fileUrl: filePath }, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: generateConfig.processingTimeoutMs,
        proxy: false,
        maxRedirects: 0,
    }).catch(() => {
        throw new ServiceUnavailable('Local PDF embedding request failed');
    });

    return response.data;
};
