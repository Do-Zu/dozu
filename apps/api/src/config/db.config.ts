import { config } from '@/config/env.config';
import { isDesktopRuntime } from '@/config/runtimePaths.config';
import logger from '@/utils/logger';

export interface IDatabaseConfig {
  connectionString: string;
  ssl: boolean | { rejectUnauthorized: boolean };
  maxConnections: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

const getDesktopConnectionString = (): string => {
  const connectionString = process.env.DOZU_DESKTOP_DATABASE_URL;
  const error = new Error('Desktop database requires a credentialed loopback DOZU_DESKTOP_DATABASE_URL');
  if (!connectionString || /[\s?#]/.test(connectionString)) throw error;

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw error;
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)
    || url.hostname !== '127.0.0.1' || !url.port || Number(url.port) < 1
    || !url.username || !url.password || !/^\/[a-zA-Z0-9_-]+$/.test(url.pathname)) {
    throw error;
  }
  return url.href;
};

const connectionString = isDesktopRuntime ? getDesktopConnectionString() : process.env.DATABASE_URL!;

if (!connectionString) {
  logger.warn('DATABASE_URL environment variable is not set');
}

const productionConfig: IDatabaseConfig = {
  connectionString,
  ssl: false , // TODO WHEN NEED SECURE: { rejectUnauthorized: false }
  maxConnections: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

const developmentConfig: IDatabaseConfig = {
  connectionString,
  ssl: false,
  maxConnections: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
};

export const dbConfig: IDatabaseConfig = config.isProduction ? productionConfig : developmentConfig;
