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
import rateLimit from './config/middlewares/rate-limit.config';
import { closeDb, db } from './libs/drizzleClient.lib';
import NotificationScheduler from './services/notification/notification.scheduler';
import { createServer } from 'http';
import { webSocketService } from './libs/websocket/socket.io';
// import { notificationWebSocketService } from './libs/websocket/notification.websocket';
import { quizActivityWebSocketService } from './libs/websocket/quizActivity.websocket';
import { startClassQuizScheduler } from './utils/quiz/classQuizScheduler.job';
import { isDesktopRuntime } from './config/runtimePaths.config';
import { migrateDesktopSchema } from './config/desktopMigrations.config';
import { startDesktopQueueProvider, stopDesktopQueueProvider } from './libs/bullmq/desktopQueue.lib';
import { startDesktopGeneration } from './services/generative/v3/desktopGeneration.service';
import { closeDesktopNotificationStreams } from './controllers/notification/desktopNotification.controller';
import { readDesktopSessionConfig } from './config/desktopSession.config';
import { asyncHandler } from './middleware/handler/handler.v2';
import { DESKTOP_SESSION_BOOTSTRAP_PATH, desktopSessionBoundary } from './middleware/desktopSession.middleware';
import { DESKTOP_SESSION_COOKIE, issueDesktopOwnerSession } from './services/auth/desktopOwnerSession.service';
import { SuccessResponse } from './core/success';

setupGlobalErrorHandlers(!isDesktopRuntime);

const app: Application = express();

// Configure trust proxy for rate limiting and IP detection
// This allows Express to trust reverse proxy headers like X-Forwarded-For
// Essential for apps running behind reverse proxies.
app.set('trust proxy', isDesktopRuntime ? false : config.trustProxy);

// const httpServer = createServer(app);

const { host, port } = config.server;

if (isDesktopRuntime) {
    app.use(cookieParser());
    app.use(desktopSessionBoundary(readDesktopSessionConfig().uiOrigin));
}

//Parsing middleware
app.use(parserMiddleware.json());
app.use(parserMiddleware.urlencoded());

app.use(helmet());
app.use(cors());

if (!isDesktopRuntime) app.use(cookieParser());

// Middleware to log requests
app.use(morganConfig);

//Rate limiting to all requests
if (config.isProduction) {
    app.use(rateLimit());
}

// webSocketService.initialize(httpServer);

// Apply success handler middleware request
app.use(successHandler);

app.get('/health', async (req: Request, res: Response) => {
    res.status(200).json({
        message: 'Hello, World!',
        code: 200,
        status: 'success',
    });
});

if (isDesktopRuntime) {
    app.post(DESKTOP_SESSION_BOOTSTRAP_PATH, asyncHandler(async (req, res) => {
        const token = await issueDesktopOwnerSession(req.headers.authorization);
        res.setHeader('Cache-Control', 'no-store');
        res.cookie(DESKTOP_SESSION_COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/api' });
        res.status(204).end();
    }));
    app.get('/api/desktop/session', (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        SuccessResponse.ok(res, req.currentUser?.user);
    });
}

app.use('/api', router);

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
if (!isDesktopRuntime) webSocketService.initialize(httpServer);

// Initialize Notification WebSocket service
// This reuses the same Socket.IO instance from base service to avoid conflicts
// notificationWebSocketService.initialize(httpServer);

// Initialize Quiz Activity WebSocket service
// This reuses the same Socket.IO instance for realtime quiz activity tracking
if (!isDesktopRuntime) quizActivityWebSocketService.initialize(httpServer);

// Start server
const handleServerListening = () => {
    db();

    // Initialize notification scheduler
    // NotificationScheduler.init();

    // Start class quiz scheduler
    if (!isDesktopRuntime) startClassQuizScheduler();

    const listeningHost = isDesktopRuntime ? '127.0.0.1' : host;
    logger.info(`Server is running at http://${listeningHost}:${port}`);
    if (!isDesktopRuntime) logger.info('WebSocket server initialized and ready for connections');
};

// Desktop services must stay on loopback even when the caller supplies a broad HOST value.
// Preserve the website's historical wildcard listener behavior.
let shuttingDown = false;
const desktopStartup = isDesktopRuntime
    ? migrateDesktopSchema().then(startDesktopQueueProvider).then(startDesktopGeneration)
    : undefined;
if (desktopStartup) {
    void desktopStartup
        .then(() => {
            if (!shuttingDown) httpServer.listen(port, '127.0.0.1', handleServerListening);
        })
        .catch(async () => {
            logger.error('Desktop database or queue migration failed. Verify local database provisioning.');
            await stopDesktopQueueProvider().catch(() => undefined);
            await closeDb();
            process.exit(1);
        });
} else {
    httpServer.listen(port, handleServerListening);
}

// Handle graceful shutdown
process.on('SIGTERM', () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('SIGTERM received. Shutting down gracefully');

    // Stop notification scheduler
    NotificationScheduler.stopAll();

    if (desktopStartup) {
        closeDesktopNotificationStreams();
        const httpClosed = httpServer.listening
            ? new Promise<void>(resolve => httpServer.close(() => resolve()))
            : Promise.resolve();
        void desktopStartup.catch(() => undefined)
            .then(() => httpClosed)
            .then(stopDesktopQueueProvider)
            .catch(() => {
                process.exitCode = 1;
                logger.error('Desktop queue shutdown failed.');
            })
            .finally(closeDb)
            .then(() => process.exit(process.exitCode ?? 0));
        return;
    }

    httpServer.close(() => {
        logger.info('Process terminated');
    });
});

export default app;
