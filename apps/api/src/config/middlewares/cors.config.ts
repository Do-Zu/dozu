import cors from 'cors';
import { config } from '../env.config';
import { isDesktopRuntime } from '../runtimePaths.config';
import { readDesktopSessionConfig } from '../desktopSession.config';

/**
 * CORS Configuration
 * Handles Cross-Origin Resource Sharing settings for different environments
 */
const corsConfig = () => {
    const developmentOptions = {
        origin: config.allowedOrigins,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Timestamp', 'X-Timezone'],
        credentials: true,
    };

    const productionOptions = {
        origin: config.allowedOrigins,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Timestamp', 'X-Timezone'],
        credentials: true,
        maxAge: 86400, // 24h
    };

    if (isDesktopRuntime) {
        return cors({ ...developmentOptions, origin: readDesktopSessionConfig().uiOrigin,
            allowedHeaders: [...developmentOptions.allowedHeaders, 'Last-Event-ID'] });
    }
    return cors(config.isDevelopment ? developmentOptions : productionOptions);
};

export default corsConfig;
