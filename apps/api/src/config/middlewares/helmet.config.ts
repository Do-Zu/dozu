import helmet from 'helmet';
import { config } from '../env.config';
import { isDesktopMode } from '../desktop.config';

/**
 * Helmet Configuration
 * Sets various HTTP headers to help secure the application
 */
const helmetConfig = () => {
  return helmet({
    contentSecurityPolicy: config.isProduction ? undefined : false,
    crossOriginEmbedderPolicy: config.isProduction,
    hidePoweredBy: true,
    hsts: config.isProduction,
    // The Desktop App UI (app://dozu) loads uploaded files from this loopback service.
    crossOriginResourcePolicy: isDesktopMode() ? { policy: 'cross-origin' } : undefined,
  });
};

export default helmetConfig;
