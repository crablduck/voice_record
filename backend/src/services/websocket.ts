import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { config } from '@/config';

// WebSocket事件类型定义
export interface SocketUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

// 扩展Socket接口
interface AuthenticatedSocket extends Socket {
  user?: SocketUser;
}

// WebSocket事件定义
export enum WebSocketEvents {
  // 连接事件
  CONNECTION = 'connection',
  DISCONNECT = 'disconnect',
  
  // 认证事件
  AUTHENTICATE = 'authenticate',
  AUTHENTICATED = 'authenticated',
  AUTH_ERROR = 'auth_error',
  
  // 录音相关事件
  RECORDING_START = 'recording_start',
  RECORDING_STOP = 'recording_stop',
  RECORDING_PROGRESS = 'recording_progress',
  RECORDING_UPLOAD_PROGRESS = 'recording_upload_progress',
  RECORDING_PROCESSING = 'recording_processing',
  RECORDING_COMPLETED = 'recording_completed',
  RECORDING_ERROR = 'recording_error',
  
  // 转录相关事件
  TRANSCRIPTION_START = 'transcription_start',
  TRANSCRIPTION_PROGRESS = 'transcription_progress',
  TRANSCRIPTION_COMPLETED = 'transcription_completed',
  TRANSCRIPTION_ERROR = 'transcription_error',
  
  // 纪要生成事件
  MINUTES_GENERATION_START = 'minutes_generation_start',
  MINUTES_GENERATION_PROGRESS = 'minutes_generation_progress',
  MINUTES_GENERATION_COMPLETED = 'minutes_generation_completed',
  MINUTES_GENERATION_ERROR = 'minutes_generation_error',
  
  // 项目相关事件
  PROJECT_UPDATED = 'project_updated',
  PROJECT_MEMBER_ADDED = 'project_member_added',
  PROJECT_MEMBER_REMOVED = 'project_member_removed',
  
  // 协作事件
  USER_JOINED_PROJECT = 'user_joined_project',
  USER_LEFT_PROJECT = 'user_left_project',
  MINUTES_EDITING = 'minutes_editing',
  MINUTES_SAVED = 'minutes_saved',
  
  // 通知事件
  NOTIFICATION = 'notification',
  
  // 系统事件
  SYSTEM_STATUS = 'system_status',
  AI_SERVICE_STATUS = 'ai_service_status'
}

// 房间管理
class RoomManager {
  private rooms: Map<string, Set<string>> = new Map();
  
  // 加入房间
  joinRoom(socketId: string, roomId: string): void {
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new Set());
    }
    this.rooms.get(roomId)!.add(socketId);
  }
  
  // 离开房间
  leaveRoom(socketId: string, roomId: string): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.delete(socketId);
      if (room.size === 0) {
        this.rooms.delete(roomId);
      }
    }
  }
  
  // 离开所有房间
  leaveAllRooms(socketId: string): void {
    for (const [roomId, room] of this.rooms.entries()) {
      if (room.has(socketId)) {
        room.delete(socketId);
        if (room.size === 0) {
          this.rooms.delete(roomId);
        }
      }
    }
  }
  
  // 获取房间成员
  getRoomMembers(roomId: string): string[] {
    return Array.from(this.rooms.get(roomId) || []);
  }
  
  // 获取所有房间
  getAllRooms(): string[] {
    return Array.from(this.rooms.keys());
  }
}

// WebSocket服务类
class WebSocketService {
  private io: Server;
  private roomManager: RoomManager;
  private connectedUsers: Map<string, AuthenticatedSocket> = new Map();
  
  constructor(io: Server) {
    this.io = io;
    this.roomManager = new RoomManager();
  }
  
  // 初始化WebSocket服务
  initialize(): void {
    this.io.on(WebSocketEvents.CONNECTION, (socket: AuthenticatedSocket) => {
      logger.info(`New WebSocket connection: ${socket.id}`);
      
      // 设置认证监听器
      this.setupAuthenticationHandlers(socket);
      
      // 设置断开连接处理
      socket.on(WebSocketEvents.DISCONNECT, () => {
        this.handleDisconnect(socket);
      });
    });
    
    logger.info('WebSocket service initialized');
  }
  
  // 设置认证处理器
  private setupAuthenticationHandlers(socket: AuthenticatedSocket): void {
    socket.on(WebSocketEvents.AUTHENTICATE, async (data: { token: string }) => {
      try {
        const { token } = data;
        
        if (!token) {
          socket.emit(WebSocketEvents.AUTH_ERROR, { error: 'Token is required' });
          return;
        }
        
        // 验证JWT令牌
        const decoded = jwt.verify(token, config.jwt.secret) as any;
        
        // 从数据库获取用户信息
        const user = await prisma.user.findUnique({
          where: { id: decoded.userId },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            isActive: true
          }
        });
        
        if (!user || !user.isActive) {
          socket.emit(WebSocketEvents.AUTH_ERROR, { error: 'Invalid user' });
          return;
        }
        
        // 设置用户信息
        socket.user = {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role
        };
        
        // 添加到已连接用户列表
        this.connectedUsers.set(socket.id, socket);
        
        // 设置已认证用户的事件处理器
        this.setupAuthenticatedHandlers(socket);
        
        // 发送认证成功事件
        socket.emit(WebSocketEvents.AUTHENTICATED, {
          user: socket.user,
          socketId: socket.id
        });
        
        logger.info(`User authenticated: ${user.email} (${socket.id})`);
      } catch (error) {
        logger.error('WebSocket authentication error:', error);
        socket.emit(WebSocketEvents.AUTH_ERROR, { error: 'Authentication failed' });
      }
    });
  }
  
  // 设置已认证用户的事件处理器
  private setupAuthenticatedHandlers(socket: AuthenticatedSocket): void {
    // 加入项目房间
    socket.on('join_project', async (data: { projectId: string }) => {
      try {
        const { projectId } = data;
        
        // 验证用户是否有权限访问项目
        const hasAccess = await this.checkProjectAccess(socket.user!.id, projectId);
        
        if (!hasAccess) {
          socket.emit('error', { error: 'Access denied to project' });
          return;
        }
        
        // 加入项目房间
        socket.join(`project:${projectId}`);
        this.roomManager.joinRoom(socket.id, `project:${projectId}`);
        
        // 通知其他项目成员
        socket.to(`project:${projectId}`).emit(WebSocketEvents.USER_JOINED_PROJECT, {
          user: socket.user,
          projectId
        });
        
        logger.info(`User ${socket.user!.email} joined project ${projectId}`);
      } catch (error) {
        logger.error('Error joining project:', error);
        socket.emit('error', { error: 'Failed to join project' });
      }
    });
    
    // 离开项目房间
    socket.on('leave_project', (data: { projectId: string }) => {
      const { projectId } = data;
      socket.leave(`project:${projectId}`);
      this.roomManager.leaveRoom(socket.id, `project:${projectId}`);
      
      // 通知其他项目成员
      socket.to(`project:${projectId}`).emit(WebSocketEvents.USER_LEFT_PROJECT, {
        user: socket.user,
        projectId
      });
      
      logger.info(`User ${socket.user!.email} left project ${projectId}`);
    });
    
    // 纪要编辑事件
    socket.on('minutes_editing', (data: { minutesId: string, content: string, position: number }) => {
      socket.broadcast.emit(WebSocketEvents.MINUTES_EDITING, {
        user: socket.user,
        ...data
      });
    });
    
    // 纪要保存事件
    socket.on('minutes_saved', (data: { minutesId: string, content: string }) => {
      socket.broadcast.emit(WebSocketEvents.MINUTES_SAVED, {
        user: socket.user,
        ...data
      });
    });
  }
  
  // 处理断开连接
  private handleDisconnect(socket: AuthenticatedSocket): void {
    if (socket.user) {
      logger.info(`User disconnected: ${socket.user.email} (${socket.id})`);
      
      // 从已连接用户列表中移除
      this.connectedUsers.delete(socket.id);
      
      // 离开所有房间
      this.roomManager.leaveAllRooms(socket.id);
    } else {
      logger.info(`Anonymous user disconnected: ${socket.id}`);
    }
  }
  
  // 检查项目访问权限
  private async checkProjectAccess(userId: string, projectId: string): Promise<boolean> {
    try {
      const projectMember = await prisma.projectMember.findUnique({
        where: {
          userId_projectId: {
            userId,
            projectId
          }
        }
      });
      
      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { ownerId: true }
      });
      
      return projectMember !== null || project?.ownerId === userId;
    } catch (error) {
      logger.error('Error checking project access:', error);
      return false;
    }
  }
  
  // 发送录音进度更新
  emitRecordingProgress(userId: string, data: any): void {
    const userSockets = this.getUserSockets(userId);
    userSockets.forEach(socket => {
      socket.emit(WebSocketEvents.RECORDING_PROGRESS, data);
    });
  }
  
  // 发送转录进度更新
  emitTranscriptionProgress(userId: string, data: any): void {
    const userSockets = this.getUserSockets(userId);
    userSockets.forEach(socket => {
      socket.emit(WebSocketEvents.TRANSCRIPTION_PROGRESS, data);
    });
  }
  
  // 发送纪要生成进度更新
  emitMinutesGenerationProgress(userId: string, data: any): void {
    const userSockets = this.getUserSockets(userId);
    userSockets.forEach(socket => {
      socket.emit(WebSocketEvents.MINUTES_GENERATION_PROGRESS, data);
    });
  }
  
  // 发送项目更新通知
  emitProjectUpdate(projectId: string, data: any): void {
    this.io.to(`project:${projectId}`).emit(WebSocketEvents.PROJECT_UPDATED, data);
  }
  
  // 发送通知
  emitNotification(userId: string, notification: any): void {
    const userSockets = this.getUserSockets(userId);
    userSockets.forEach(socket => {
      socket.emit(WebSocketEvents.NOTIFICATION, notification);
    });
  }
  
  // 广播系统状态
  broadcastSystemStatus(status: any): void {
    this.io.emit(WebSocketEvents.SYSTEM_STATUS, status);
  }
  
  // 广播AI服务状态
  broadcastAIServiceStatus(status: any): void {
    this.io.emit(WebSocketEvents.AI_SERVICE_STATUS, status);
  }
  
  // 获取用户的所有Socket连接
  private getUserSockets(userId: string): AuthenticatedSocket[] {
    const userSockets: AuthenticatedSocket[] = [];
    
    for (const socket of this.connectedUsers.values()) {
      if (socket.user?.id === userId) {
        userSockets.push(socket);
      }
    }
    
    return userSockets;
  }
  
  // 获取在线用户统计
  getOnlineStats(): { totalConnections: number; authenticatedUsers: number; rooms: string[] } {
    const authenticatedUsers = Array.from(this.connectedUsers.values())
      .filter(socket => socket.user)
      .length;
    
    return {
      totalConnections: this.connectedUsers.size,
      authenticatedUsers,
      rooms: this.roomManager.getAllRooms()
    };
  }
}

// 全局WebSocket服务实例
let webSocketService: WebSocketService;

// 设置WebSocket服务
export function setupWebSocket(io: Server): WebSocketService {
  webSocketService = new WebSocketService(io);
  webSocketService.initialize();
  return webSocketService;
}

// 获取WebSocket服务实例
export function getWebSocketService(): WebSocketService {
  if (!webSocketService) {
    throw new Error('WebSocket service not initialized');
  }
  return webSocketService;
}

// 导出WebSocket服务类
export { WebSocketService };