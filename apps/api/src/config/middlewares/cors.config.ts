import cors from 'cors';
import { config } from '../env.config';
import { isDesktopMode, LAUNCH_TOKEN_HEADER } from '../desktop.config';

// The Desktop App UI sends its launch token; the Website build does not.
const desktopHeaders = isDesktopMode() ? [LAUNCH_TOKEN_HEADER] : [];

/**
 * CORS Configuration
 * Handles Cross-Origin Resource Sharing settings for different environments
 */
const corsConfig = () => {
    const developmentOptions = {
        origin: config.allowedOrigins,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Timestamp', 'X-Timezone', ...desktopHeaders],
        credentials: true,
    };

    const productionOptions = {
        origin: config.allowedOrigins,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Timestamp', 'X-Timezone', ...desktopHeaders],
        credentials: true,
        maxAge: 86400, // 24h
    };

    return cors(config.isDevelopment ? developmentOptions : productionOptions);
};

export default corsConfig;
