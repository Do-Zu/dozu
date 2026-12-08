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
import { launchTokenGuard } from './config/desktop.config';
import rateLimit from './config/middlewares/rate-limit.config';
import { db } from './libs/drizzleClient.lib';
import NotificationScheduler from './services/notification/notification.scheduler';
import { createServer } from 'http';
import { webSocketService } from './libs/websocket/socket.io';
// import { notificationWebSocketService } from './libs/websocket/notification.websocket';
import { quizActivityWebSocketService } from './libs/websocket/quizActivity.websocket';
import { jobQueue } from './libs/queue';
import { startClassQuizScheduler } from './utils/quiz/classQuizScheduler.job';
import { closeDatabaseOnShutdownMessage } from './desktop/db/shutdown';
import { startDesktopDatabase, stopDesktopDatabase } from './desktop/db/startDesktopDatabase';

setupGlobalErrorHandlers();

const app: Application = express();

// Configure trust proxy for rate limiting and IP detection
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

//Rate limiting to all requests
if (config.isProduction) {
    app.use(rateLimit());
}

// webSocketService.initialize(httpServer);

// Apply success handler middleware request
app.use(successHandler);

app.get('/health', launchTokenGuard(), async (req: Request, res: Response) => {
    res.status(200).json({
        message: 'Hello, World!',
        code: 200,
        status: 'success',
    });
});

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
webSocketService.initialize(httpServer);

// Initialize Notification WebSocket service
// This reuses the same Socket.IO instance from base service to avoid conflicts
// notificationWebSocketService.initialize(httpServer);

// Initialize Quiz Activity WebSocket service
// This reuses the same Socket.IO instance for realtime quiz activity tracking
quizActivityWebSocketService.initialize(httpServer);

// Desktop App: open and migrate the Learner's database before accepting any request.
// If that fails the service exits non-zero; the supervisor reports the message to the Learner.
const databaseReady = startDesktopDatabase().catch(error => {
    logger.error(`Database startup failed: ${error instanceof Error ? error.message : String(error)}`);
    process.stderr.write(`Database startup failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
});

// Start server
const server = httpServer;
databaseReady.then(() => server.listen(port, () => {
    db();

    // Initialize notification scheduler
    // NotificationScheduler.init();

    // Start class quiz scheduler
    startClassQuizScheduler();

    logger.info(`Server is running at http://${host}:${port}`);
    logger.info('WebSocket server initialized and ready for connections');
}));

// Handle graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM received. Shutting down gracefully');

    // Stop notification scheduler
    NotificationScheduler.stopAll();

    // Let running generation jobs finish before the process exits.
    void jobQueue.stop();

    server.close(() => {
        stopDesktopDatabase().finally(() => logger.info('Process terminated'));
    });
});

// Desktop App: it posts a shutdown request on quit because utilityProcess.kill() is a hard stop on Windows.
// The Desktop database (apps/api/src/desktop/db) is not opened by this entry yet; when it is, close it here
// (`await database.close()` takes the exit backup and releases the data folder lock).
if (process.env.DOZU_DESKTOP === '1') {
    closeDatabaseOnShutdownMessage((process as unknown as { parentPort?: { on: never } }).parentPort, async () => {
        await new Promise<void>(resolve => {
            server.close(() => resolve());
            server.closeAllConnections(); // open sockets (WebSocket, keep-alive) must not hold the quit
        });
    });
}

export default app;
