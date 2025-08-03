import { io, Socket } from 'socket.io-client';
import { toast } from 'sonner';

// WebSocket事件类型定义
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
  
  // 转录相关事件
  TRANSCRIPTION_START = 'transcription_start',
  TRANSCRIPTION_PROGRESS = 'transcription_progress',
  TRANSCRIPTION_COMPLETE = 'transcription_complete',
  TRANSCRIPTION_ERROR = 'transcription_error',
  
  // 会议纪要相关事件
  MINUTES_GENERATION_START = 'minutes_generation_start',
  MINUTES_GENERATION_PROGRESS = 'minutes_generation_progress',
  MINUTES_GENERATION_COMPLETE = 'minutes_generation_complete',
  MINUTES_GENERATION_ERROR = 'minutes_generation_error',
  
  // AI服务状态
  AI_SERVICE_STATUS = 'ai_service_status',
  
  // 项目相关事件
  PROJECT_UPDATE = 'project_update',
  
  // 通知事件
  NOTIFICATION = 'notification'
}

// WebSocket事件数据类型
export interface RecordingProgressData {
  recordingId: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  message: string;
  error?: string;
}

export interface TranscriptionProgressData {
  recordingId: string;
  transcriptionId: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  message: string;
  progress?: number;
  result?: {
    text: string;
    segments?: Array<{
      start: number;
      end: number;
      text: string;
    }>;
    language?: string;
    confidence?: number;
  };
  error?: string;
}

export interface MinutesGenerationProgressData {
  transcriptionId: string;
  minutesId: string;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  message: string;
  progress?: number;
  result?: {
    content: string;
    summary: string;
    keyPoints: string[];
    actionItems: string[];
    decisions: string[];
  };
  error?: string;
}

export interface AIServiceStatusData {
  whisperAvailable: boolean;
  ollamaAvailable: boolean;
  lastChecked: string;
}

// WebSocket服务类
class WebSocketService {
  private socket: Socket | null = null;
  private isConnected = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectDelay = 1000;
  private eventListeners: Map<string, Set<Function>> = new Map();

  constructor() {
    this.connect();
  }

  // 连接WebSocket
  private connect() {
    const token = localStorage.getItem('auth_token');
    const wsUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001';

    this.socket = io(wsUrl, {
      auth: {
        token
      },
      transports: ['websocket', 'polling'],
      timeout: 20000,
      forceNew: true
    });

    this.setupEventHandlers();
  }

  // 设置事件处理器
  private setupEventHandlers() {
    if (!this.socket) return;

    // 连接成功
    this.socket.on('connect', () => {
      console.log('WebSocket connected:', this.socket?.id);
      this.isConnected = true;
      this.reconnectAttempts = 0;
      
      // 发送认证信息
      const token = localStorage.getItem('auth_token');
      if (token) {
        this.socket?.emit(WebSocketEvents.AUTHENTICATE, { token });
      }
    });

    // 认证成功
    this.socket.on(WebSocketEvents.AUTHENTICATED, (data) => {
      console.log('WebSocket authenticated:', data);
      toast.success('实时连接已建立');
    });

    // 认证失败
    this.socket.on(WebSocketEvents.AUTH_ERROR, (error) => {
      console.error('WebSocket auth error:', error);
      toast.error('实时连接认证失败');
    });

    // 连接断开
    this.socket.on('disconnect', (reason) => {
      console.log('WebSocket disconnected:', reason);
      this.isConnected = false;
      
      if (reason === 'io server disconnect') {
        // 服务器主动断开，需要重新连接
        this.reconnect();
      }
    });

    // 连接错误
    this.socket.on('connect_error', (error) => {
      console.error('WebSocket connection error:', error);
      this.isConnected = false;
      this.reconnect();
    });

    // 录音进度事件
    this.socket.on(WebSocketEvents.RECORDING_PROGRESS, (data: RecordingProgressData) => {
      console.log('Recording progress:', data);
      this.emit('recordingProgress', data);
      
      if (data.status === 'COMPLETED') {
        toast.success('录音处理完成');
      } else if (data.status === 'FAILED') {
        toast.error(`录音处理失败: ${data.error || data.message}`);
      }
    });

    // 转录进度事件
    this.socket.on(WebSocketEvents.TRANSCRIPTION_PROGRESS, (data: TranscriptionProgressData) => {
      console.log('Transcription progress:', data);
      this.emit('transcriptionProgress', data);
      
      if (data.status === 'COMPLETED') {
        toast.success('音频转录完成');
      } else if (data.status === 'FAILED') {
        toast.error(`转录失败: ${data.error || data.message}`);
      }
    });

    // 会议纪要生成进度事件
    this.socket.on(WebSocketEvents.MINUTES_GENERATION_PROGRESS, (data: MinutesGenerationProgressData) => {
      console.log('Minutes generation progress:', data);
      this.emit('minutesGenerationProgress', data);
      
      if (data.status === 'COMPLETED') {
        toast.success('会议纪要生成完成');
      } else if (data.status === 'FAILED') {
        toast.error(`纪要生成失败: ${data.error || data.message}`);
      }
    });

    // AI服务状态更新
    this.socket.on(WebSocketEvents.AI_SERVICE_STATUS, (data: AIServiceStatusData) => {
      console.log('AI service status:', data);
      this.emit('aiServiceStatus', data);
    });

    // 通知事件
    this.socket.on(WebSocketEvents.NOTIFICATION, (data) => {
      console.log('Notification:', data);
      this.emit('notification', data);
      
      if (data.type === 'success') {
        toast.success(data.message);
      } else if (data.type === 'error') {
        toast.error(data.message);
      } else {
        toast.info(data.message);
      }
    });
  }

  // 重新连接
  private reconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('Max reconnection attempts reached');
      toast.error('无法连接到服务器，请刷新页面重试');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    
    console.log(`Attempting to reconnect in ${delay}ms (attempt ${this.reconnectAttempts})`);
    
    setTimeout(() => {
      if (!this.isConnected) {
        this.connect();
      }
    }, delay);
  }

  // 添加事件监听器
  public on(event: string, callback: Function) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)?.add(callback);
  }

  // 移除事件监听器
  public off(event: string, callback: Function) {
    this.eventListeners.get(event)?.delete(callback);
  }

  // 触发事件
  private emit(event: string, data: any) {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error('Error in event listener:', error);
        }
      });
    }
  }

  // 发送事件到服务器
  public send(event: string, data?: any) {
    if (this.socket && this.isConnected) {
      this.socket.emit(event, data);
    } else {
      console.warn('WebSocket not connected, cannot send event:', event);
    }
  }

  // 加入项目房间
  public joinProject(projectId: string) {
    this.send('join_project', { projectId });
  }

  // 离开项目房间
  public leaveProject(projectId: string) {
    this.send('leave_project', { projectId });
  }

  // 开始录音
  public startRecording(recordingId: string, projectId: string) {
    this.send(WebSocketEvents.RECORDING_START, { recordingId, projectId });
  }

  // 停止录音
  public stopRecording(recordingId: string) {
    this.send(WebSocketEvents.RECORDING_STOP, { recordingId });
  }

  // 开始转录
  public startTranscription(recordingId: string, options?: { language?: string; model?: string }) {
    this.send(WebSocketEvents.TRANSCRIPTION_START, { recordingId, ...options });
  }

  // 开始生成会议纪要
  public startMinutesGeneration(transcriptionId: string, options?: any) {
    this.send(WebSocketEvents.MINUTES_GENERATION_START, { transcriptionId, ...options });
  }

  // 获取连接状态
  public getConnectionStatus() {
    return {
      connected: this.isConnected,
      socketId: this.socket?.id
    };
  }

  // 断开连接
  public disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.isConnected = false;
    }
  }

  // 清理资源
  public cleanup() {
    this.eventListeners.clear();
    this.disconnect();
  }
}

// 创建全局WebSocket服务实例
let webSocketService: WebSocketService | null = null;

// 获取WebSocket服务实例
export function getWebSocketService(): WebSocketService {
  if (!webSocketService) {
    webSocketService = new WebSocketService();
  }
  return webSocketService;
}

// 清理WebSocket服务
export function cleanupWebSocketService() {
  if (webSocketService) {
    webSocketService.cleanup();
    webSocketService = null;
  }
}

export default WebSocketService;