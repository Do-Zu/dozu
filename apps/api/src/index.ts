import './register';
import express, { Application, Request, Response, NextFunction } from 'express';
import { config } from './config/env.config';
import { handleError, NotFoundError, setupGlobalErrorHandlers } from './core/error';
import { parserMiddleware } from './config/middlewares/parse.config';
import logger from './utils/logger';
import morganConfig from './config/middlewares/morgan.config';
import successHandler from './core/success';
import router from './routes/api.routes';
import helmet from './config/middlewares/helmet.config';
import cookieParser from 'cookie-parser';
import cors from './config/middlewares/cors.config';
import { isDesktopMode, launchTokenGuard, listenHost } from './config/desktop.config';
import { db } from './libs/drizzleClient.lib';
import NotificationScheduler from './services/notification/notification.scheduler';
import { createServer } from 'http';
import { webSocketService } from './libs/websocket/socket.io';
// import { notificationWebSocketService } from './libs/websocket/notification.websocket';
import { jobQueue } from './libs/queue';
import { closeDatabaseOnShutdownMessage } from './desktop/db/shutdown';
import { createHealthHandler, readiness } from './desktop/readiness';
import { startDesktopDatabase, stopDesktopDatabase } from './desktop/db/startDesktopDatabase';
import { ensureLearner } from './desktop/learner';
import { startWebsiteGenerationJobs } from './services/generative/v3/startWebsiteGenerationJobs';
import { dbConfig } from './config/db.config';
import { installProviderResolver } from './ai/installProviderResolver';
import type { ParentPortLike } from './ai/secretStore';
import { providerConnectionRepo } from './repositories/ai/providerConnection.repo';

setupGlobalErrorHandlers();

const app: Application = express();

// Configure trust proxy for IP detection
// This allows Express to trust reverse proxy headers like X-Forwarded-For
// Essential for apps running behind reverse proxies.
app.set('trust proxy', config.trustProxy);

// const httpServer = createServer(app);

const { host, port } = config.server;

//Parsing middleware
app.use(parserMiddleware.json());
app.use(parserMiddleware.urlencoded());

app.use(helmet());
app.use(cors());

app.use(cookieParser());

// Middleware to log requests
app.use(morganConfig);

// webSocketService.initialize(httpServer);

// Apply success handler middleware request
app.use(successHandler);

// Readiness: 200 once the database is open and migrated (desktop), 503 before. The supervisor polls it.
app.get('/health', launchTokenGuard(), createHealthHandler(readiness));

// Until the database is open and migrated nothing but /health is served.
app.use((_req: Request, res: Response, next: NextFunction) => {
    if (readiness.isReady()) return next();
    res.status(503).json({ status: 'error', code: 503, message: 'Local Service is starting' });
});

// Every API route (including streaming/SSE and file endpoints) needs the per-launch token in the Desktop App.
app.use('/api', launchTokenGuard(), router);

// Handle 404 errors for undefined routes
app.all('*', (req: Request, _res: Response, next: NextFunction) => {
    next(new NotFoundError(`Can't find ${req.originalUrl} on this server!`));
});

// Global error handler
app.use(handleError);

// Create HTTP server from Express app
const httpServer = createServer(app);

// Initialize base WebSocket server first (for job-based connections)
// This creates the Socket.IO server instance
webSocketService.initialize(httpServer);

// Initialize Notification WebSocket service
// This reuses the same Socket.IO instance from base service to avoid conflicts
// notificationWebSocketService.initialize(httpServer);

// Bind the port at once so the supervisor can poll /health; the gate above answers 503 until the
// Desktop App's database is open and migrated (readiness), so no request sees an unmigrated database.
const server = httpServer;
// Desktop App: loopback only, never the LAN (listenHost); the Website build keeps Node's default.
const bindHost = listenHost();
const onListening = () => {
    logger.info(`Server is running at http://${bindHost ?? host}:${port}`);
    logger.info('WebSocket server initialized and ready for connections');
};
if (bindHost) server.listen(port, bindHost, onListening);
else server.listen(port, onListening);

// Desktop App: open and migrate the Learner's database. If that fails the service exits non-zero;
// the supervisor reports the message to the Learner.
startDesktopDatabase()
    .then(async () => {
        db();

        // Where the AI Provider connections come from: the Learner's stored ones in the Desktop App (their secrets are
        // asked of the main process), a developer's DOZU_DEV_AI_* connection in the Website build.
        installProviderResolver({
            env: process.env,
            parentPort: (process as unknown as { parentPort?: ParentPortLike }).parentPort,
            repo: providerConnectionRepo,
        });

        // The Website runs on the same Local Service: its Postgres gets the one Learner, and generation jobs on pg-boss
        // (the Desktop App did both in startDesktopDatabase).
        if (!isDesktopMode()) {
            await ensureLearner(db());
            await startWebsiteGenerationJobs({
                db: db(),
                connection: {
                    connectionString: dbConfig.connectionString,
                    ssl: dbConfig.ssl,
                    max: Math.min(dbConfig.maxConnections, 10),
                },
            });
        }

        // Initialize notification scheduler
        // NotificationScheduler.init();

    })
    .catch(error => {
        logger.error(`Database startup failed: ${error instanceof Error ? error.message : String(error)}`);
        process.stderr.write(`Database startup failed: ${error instanceof Error ? error.message : String(error)}
`);
        process.exit(1);
    });

// Handle graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM received. Shutting down gracefully');

    // Stop notification scheduler
    NotificationScheduler.stopAll();

    server.close(() => {
        // Let running generation jobs finish, then close the database (the Desktop App's stop takes both in order).
        (isDesktopMode() ? stopDesktopDatabase() : jobQueue.stop()).finally(() => logger.info('Process terminated'));
    });
});

// Desktop App: it posts a shutdown request on quit because utilityProcess.kill() is a hard stop on Windows.
// Stopping the desktop database drains the job queue, takes the exit backup and releases the data folder lock.
if (process.env.DOZU_DESKTOP === '1') {
    closeDatabaseOnShutdownMessage((process as unknown as { parentPort?: { on: never } }).parentPort, async () => {
        await new Promise<void>(resolve => {
            server.close(() => resolve());
            server.closeAllConnections(); // open sockets (WebSocket, keep-alive) must not hold the quit
        });
        await stopDesktopDatabase();
    });
}

export default app;
