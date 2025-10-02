import { WebSocketServer, WebSocket } from 'ws';
import { Server as HttpServer } from 'http';
import { parse as parseUrl } from 'url';
import { parse as parseQuery } from 'querystring';
import jwt from 'jsonwebtoken';
import { config } from '../utils/config';

export interface WebSocketMessage {
  type: string;
  data: any;
  timestamp: number;
}

export interface ClientConnection {
  ws: WebSocket;
  id: string;
  merchantId?: string;
  rooms: Set<string>;
  authenticated: boolean;
  lastPing: number;
}

export interface PaymentStatusUpdate {
  paymentId: string;
  status: 'pending' | 'detected' | 'confirmed' | 'failed' | 'expired';
  amount?: number;
  transactionHash?: string;
  confirmations?: number;
  timestamp: number;
}

export interface WithdrawalStatusUpdate {
  withdrawalId: string;
  status: 'pending' | 'processing' | 'broadcasted' | 'confirmed' | 'failed' | 'cancelled';
  transactionHash?: string;
  confirmations?: number;
  errorMessage?: string;
  timestamp: number;
}

export class WebSocketService {
  private static instance: WebSocketService;
  private wss: WebSocketServer;
  private clients: Map<string, ClientConnection> = new Map();
  private rooms: Map<string, Set<string>> = new Map(); // roomId -> Set of clientIds
  private pingInterval: NodeJS.Timeout | undefined;

  private constructor() {
    this.wss = new WebSocketServer({ noServer: true });
    this.setupEventHandlers();
    this.startPingPong();
  }

  public static getInstance(): WebSocketService {
    if (!WebSocketService.instance) {
      WebSocketService.instance = new WebSocketService();
    }
    return WebSocketService.instance;
  }

  /**
   * Initialize WebSocket server with HTTP server
   */
  public initialize(server: HttpServer): void {
    server.on('upgrade', (request, socket, head) => {
      const { pathname, query } = parseUrl(request.url || '', true);
      
      if (pathname === '/ws') {
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    });

    console.log('✅ WebSocket service initialized on /ws endpoint');
  }

  private setupEventHandlers(): void {
    this.wss.on('connection', (ws, request) => {
      this.handleConnection(ws, request);
    });
  }

  private handleConnection(ws: WebSocket, request: any): void {
    const clientId = this.generateClientId();
    const client: ClientConnection = {
      ws,
      id: clientId,
      rooms: new Set(),
      authenticated: false,
      lastPing: Date.now(),
    };

    this.clients.set(clientId, client);

    console.log(`🔌 WebSocket client connected: ${clientId}`);

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        this.handleMessage(client, message);
      } catch (error) {
        console.error('WebSocket message parse error:', error);
        this.sendError(client, 'Invalid message format');
      }
    });

    ws.on('close', () => {
      this.handleDisconnection(client);
    });

    ws.on('error', (error) => {
      console.error(`WebSocket error for client ${clientId}:`, error);
      this.handleDisconnection(client);
    });

    ws.on('pong', () => {
      client.lastPing = Date.now();
    });

    // Send welcome message
    this.send(client, {
      type: 'connected',
      data: {
        clientId,
        timestamp: Date.now(),
      },
      timestamp: Date.now(),
    });
  }

  private handleMessage(client: ClientConnection, message: any): void {
    const { type, data } = message;

    switch (type) {
      case 'authenticate':
        this.handleAuthentication(client, data);
        break;

      case 'join_room':
        this.handleJoinRoom(client, data);
        break;

      case 'leave_room':
        this.handleLeaveRoom(client, data);
        break;

      case 'ping':
        this.send(client, {
          type: 'pong',
          data: { timestamp: Date.now() },
          timestamp: Date.now(),
        });
        break;

      default:
        this.sendError(client, `Unknown message type: ${type}`);
    }
  }

  private handleAuthentication(client: ClientConnection, data: any): void {
    try {
      const { token, apiKey } = data;

      if (token) {
        // JWT authentication
        const payload = jwt.verify(token, config.jwtSecret) as any;
        client.merchantId = payload.merchantId;
        client.authenticated = true;
      } else if (apiKey) {
        // API key authentication (simplified for now)
        // In production, you'd validate the API key against the database
        client.authenticated = true;
        client.merchantId = 'api-key-merchant'; // Would be resolved from API key
      }

      if (client.authenticated) {
        this.send(client, {
          type: 'authenticated',
          data: { success: true },
          timestamp: Date.now(),
        });
        console.log(`🔐 Client ${client.id} authenticated as merchant: ${client.merchantId}`);
      } else {
        throw new Error('Invalid credentials');
      }
    } catch (error) {
      console.error('Authentication failed:', error);
      this.sendError(client, 'Authentication failed');
    }
  }

  private handleJoinRoom(client: ClientConnection, data: any): void {
    const { room } = data;
    if (!room || typeof room !== 'string') {
      this.sendError(client, 'Invalid room name');
      return;
    }

    // For payment and withdrawal rooms, we might want to check permissions
    if (room.startsWith('payment:') || room.startsWith('withdrawal:')) {
      // Public checkout pages can join payment rooms
      // Withdrawal rooms require authentication
      if (room.startsWith('withdrawal:') && !client.authenticated) {
        this.sendError(client, 'Authentication required for withdrawal rooms');
        return;
      }
    }

    this.joinRoom(client, room);
    
    this.send(client, {
      type: 'joined_room',
      data: { room },
      timestamp: Date.now(),
    });

    console.log(`📍 Client ${client.id} joined room: ${room}`);
  }

  private handleLeaveRoom(client: ClientConnection, data: any): void {
    const { room } = data;
    if (!room || typeof room !== 'string') {
      this.sendError(client, 'Invalid room name');
      return;
    }

    this.leaveRoom(client, room);
    
    this.send(client, {
      type: 'left_room',
      data: { room },
      timestamp: Date.now(),
    });
  }

  private handleDisconnection(client: ClientConnection): void {
    // Remove client from all rooms
    client.rooms.forEach(room => {
      this.leaveRoom(client, room);
    });

    // Remove client from connections
    this.clients.delete(client.id);

    console.log(`🔌 WebSocket client disconnected: ${client.id}`);
  }

  private joinRoom(client: ClientConnection, roomId: string): void {
    client.rooms.add(roomId);
    
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new Set());
    }
    
    this.rooms.get(roomId)!.add(client.id);
  }

  private leaveRoom(client: ClientConnection, roomId: string): void {
    client.rooms.delete(roomId);
    
    const room = this.rooms.get(roomId);
    if (room) {
      room.delete(client.id);
      if (room.size === 0) {
        this.rooms.delete(roomId);
      }
    }
  }

  private send(client: ClientConnection, message: WebSocketMessage): void {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(message));
    }
  }

  private sendError(client: ClientConnection, error: string): void {
    this.send(client, {
      type: 'error',
      data: { error },
      timestamp: Date.now(),
    });
  }

  /**
   * Broadcast payment status update to payment room
   */
  public broadcastPaymentUpdate(update: PaymentStatusUpdate): void {
    const roomId = `payment:${update.paymentId}`;
    this.broadcastToRoom(roomId, {
      type: 'payment_update',
      data: update,
      timestamp: Date.now(),
    });

    console.log(`📡 Broadcasted payment update for ${update.paymentId}: ${update.status}`);
  }

  /**
   * Broadcast withdrawal status update to withdrawal room
   */
  public broadcastWithdrawalUpdate(update: WithdrawalStatusUpdate): void {
    const roomId = `withdrawal:${update.withdrawalId}`;
    this.broadcastToRoom(roomId, {
      type: 'withdrawal_update',
      data: update,
      timestamp: Date.now(),
    });

    console.log(`📡 Broadcasted withdrawal update for ${update.withdrawalId}: ${update.status}`);
  }

  private broadcastToRoom(roomId: string, message: WebSocketMessage): void {
    const room = this.rooms.get(roomId);
    if (!room || room.size === 0) {
      return;
    }

    room.forEach(clientId => {
      const client = this.clients.get(clientId);
      if (client) {
        this.send(client, message);
      }
    });
  }

  /**
   * Start ping-pong to keep connections alive
   */
  private startPingPong(): void {
    this.pingInterval = setInterval(() => {
      const now = Date.now();
      
      this.clients.forEach((client, clientId) => {
        if (now - client.lastPing > 60000) { // 60 seconds timeout
          console.log(`⏰ Client ${clientId} timed out, disconnecting`);
          client.ws.terminate();
          this.handleDisconnection(client);
        } else if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      });
    }, 30000); // Ping every 30 seconds
  }

  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substring(2)}`;
  }

  /**
   * Get connection statistics
   */
  public getStats(): {
    totalClients: number;
    authenticatedClients: number;
    totalRooms: number;
    rooms: Record<string, number>;
  } {
    const authenticatedClients = Array.from(this.clients.values())
      .filter(client => client.authenticated).length;

    const roomStats: Record<string, number> = {};
    this.rooms.forEach((clients, roomId) => {
      roomStats[roomId] = clients.size;
    });

    return {
      totalClients: this.clients.size,
      authenticatedClients,
      totalRooms: this.rooms.size,
      rooms: roomStats,
    };
  }

  /**
   * Cleanup method
   */
  public cleanup(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
    }
    
    this.clients.forEach(client => {
      client.ws.close();
    });
    
    this.wss.close();
  }
}

export default WebSocketService;