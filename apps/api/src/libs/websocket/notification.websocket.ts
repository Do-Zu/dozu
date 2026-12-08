import { Socket } from 'socket.io';
import logger from '@/utils/logger';
import { WebSocketService, webSocketService } from './socket.io';
import { Server as HttpServer } from 'http';

/**
 * Notification WebSocket Service
 * Handles user registration and notification delivery via WebSocket
 * Keeps socket presence in process memory: the Local Service is a single instance
 */
export class NotificationWebSocketService extends WebSocketService {
  private static notificationInstance: NotificationWebSocketService;
  
  // Local socket storage: socketId -> Socket object
  private socketStorage: Map<string, Socket> = new Map();

  // Presence: userId -> socketIds, and socketId -> userId
  private userSockets: Map<string, Set<string>> = new Map();
  private socketUser: Map<string, string> = new Map();

  private constructor() {
    super();
  }

  public static getInstance(): NotificationWebSocketService {
    if (!NotificationWebSocketService.notificationInstance) {
      NotificationWebSocketService.notificationInstance = new NotificationWebSocketService();
    }
    return NotificationWebSocketService.notificationInstance;
  }

  public initialize(httpServer: HttpServer): void {
    // Reuse the base WebSocketService's io instance if it's already initialized
    // This prevents creating multiple Socket.IO servers on the same HTTP server
    const baseIO = webSocketService.getIO();
    
    if (baseIO) {
      // Base service is already initialized, reuse its io instance
      this.setIO(baseIO);
    } else {
      // Base service not initialized yet, initialize it first
      // This should not happen if initialization order is correct, but handle it gracefully
      webSocketService.initialize(httpServer);
      const io = webSocketService.getIO();
      if (io) {
        this.setIO(io);
      } else {
        logger.error('Failed to initialize base WebSocketService');
        return;
      }
    }
    
    // Setup notification-specific listeners on existing connections
    this.setupNotificationListeners();
  }

  private setupNotificationListeners(): void {
    const io = this.getIO();
    if (!io) {
      logger.warn('Cannot setup notification listeners: IO instance not available');
      return;
    }

    // Listen to existing connections and new connections
    io.sockets.sockets.forEach((socket) => {
      this.setupSocketListeners(socket);
    });

    // Listen for new connections
    io.on('connection', (socket: Socket) => {
      this.setupSocketListeners(socket);
    });
  }

  private setupSocketListeners(socket: Socket): void {
    // Store socket in local storage
    this.socketStorage.set(socket.id, socket);

    // Register user for notifications
    socket.on('register-user', async (userId: string) => {
      await this.registerUser(socket, userId);
    });

    // Note: Disconnect is handled by parent class which calls onSocketDisconnect hook
  }

  /**
   * Register a user's socket for notifications
   */
  private async registerUser(socket: Socket, userId: string): Promise<void> {
    if (!userId) {
      logger.warn(`Received empty userId from socket ${socket.id}`);
      return;
    }

    try {
      const socketId = socket.id;
      
      // Store socket in local storage
      this.socketStorage.set(socketId, socket);

      this.socketUser.set(socketId, userId);
      const sockets = this.userSockets.get(userId) ?? new Set<string>();
      sockets.add(socketId);
      this.userSockets.set(userId, sockets);

      logger.info(
        `User ${userId} registered for notifications on socket ${socketId} (Total sockets: ${sockets.size})`
      );

      // Confirm registration to client
      socket.emit('user-registered', { userId, socketId });
    } catch (error) {
      logger.error(`Failed to register user ${userId} for socket ${socket.id}:`, error);
    }
  }

  /**
   * Handle socket disconnect - called by parent class
   */
  protected onSocketDisconnect(socket: Socket): void {
    // Call async handler but don't wait for it
    this.handleDisconnect(socket).catch(error => {
      logger.error(`Error in handleDisconnect for socket ${socket.id}:`, error);
    });
  }

  private async handleDisconnect(socket: Socket): Promise<void> {
    const socketId = socket.id;
    const userId = this.socketUser.get(socketId);

    if (userId) {
      this.removeSocket(userId, socketId);
      logger.info(`User ${userId} disconnected from socket ${socketId}`);
    }

    this.socketStorage.delete(socketId);
  }

  private removeSocket(userId: string, socketId: string): void {
    this.socketUser.delete(socketId);
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;

    sockets.delete(socketId);
    if (sockets.size === 0) this.userSockets.delete(userId);
  }

  /**
   * Send notification to a specific user
   */
  public async sendToUser(
    userId: string,
    event: string,
    data: Record<string, unknown>
  ): Promise<boolean> {
    try {
      const socketIds = [...(this.userSockets.get(userId) ?? [])];

      if (socketIds.length === 0) {
        logger.debug(`No active sockets found for user ${userId}`);
        return false;
      }

      // Send to all active sockets
      let sent = false;
      const invalidSocketIds: string[] = [];

      for (const socketId of socketIds) {
        const socket = this.socketStorage.get(socketId);
        
        if (socket && socket.connected) {
          socket.emit(event, data);
          sent = true;
        } else {
          // Mark invalid socket ID for cleanup
          invalidSocketIds.push(socketId);
          logger.debug(`Removing invalid socket ${socketId} for user ${userId}`);
        }
      }

      for (const socketId of invalidSocketIds) {
        this.removeSocket(userId, socketId);
      }

      if (sent) {
        const validSocketCount = socketIds.length - invalidSocketIds.length;
        logger.info(
          `Sent ${event} to user ${userId} on ${validSocketCount} socket(s)`
        );
      }

      return sent;
    } catch (error) {
      logger.error(`Failed to send ${event} to user ${userId}:`, error);
      return false;
    }
  }

  /**
   * Get count of active sockets for a user
   */
  public async getUserSocketCount(userId: string): Promise<number> {
    try {
      const socketIds = [...(this.userSockets.get(userId) ?? [])];

      if (socketIds.length === 0) {
        return 0;
      }
      
      // Count only connected sockets
      let count = 0;
      for (const socketId of socketIds) {
        const socket = this.socketStorage.get(socketId);
        if (socket && socket.connected) {
          count++;
        }
      }

      return count;
    } catch (error) {
      logger.error(`Failed to get socket count for user ${userId}:`, error);
      return 0;
    }
  }

  /**
   * Check if user is online
   */
  public async isUserOnline(userId: string): Promise<boolean> {
    const count = await this.getUserSocketCount(userId);
    return count > 0;
  }

  /**
   * Get all socket IDs for a user (for debugging)
   */
  public async getUserSocketIds(userId: string): Promise<string[]> {
    try {
      return [...(this.userSockets.get(userId) ?? [])];
    } catch (error) {
      logger.error(`Failed to get socket IDs for user ${userId}:`, error);
      return [];
    }
  }
}

export const notificationWebSocketService = NotificationWebSocketService.getInstance();

