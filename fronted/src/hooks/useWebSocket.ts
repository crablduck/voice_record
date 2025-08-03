import { useEffect, useRef, useCallback } from 'react';
import { getWebSocketService, WebSocketEvents, RecordingProgressData, TranscriptionProgressData, MinutesGenerationProgressData, AIServiceStatusData } from '../services/websocket';

// WebSocket Hook
export const useWebSocket = () => {
  const wsService = useRef(getWebSocketService());

  useEffect(() => {
    // 组件卸载时清理
    return () => {
      // 注意：不要在这里清理全局服务，因为其他组件可能还在使用
    };
  }, []);

  const send = useCallback((event: string, data?: any) => {
    wsService.current.send(event, data);
  }, []);

  const on = useCallback((event: string, callback: Function) => {
    wsService.current.on(event, callback);
  }, []);

  const off = useCallback((event: string, callback: Function) => {
    wsService.current.off(event, callback);
  }, []);

  const joinProject = useCallback((projectId: string) => {
    wsService.current.joinProject(projectId);
  }, []);

  const leaveProject = useCallback((projectId: string) => {
    wsService.current.leaveProject(projectId);
  }, []);

  const getConnectionStatus = useCallback(() => {
    return wsService.current.getConnectionStatus();
  }, []);

  return {
    send,
    on,
    off,
    joinProject,
    leaveProject,
    getConnectionStatus
  };
};

// 录音进度监听Hook
export const useRecordingProgress = (callback: (data: RecordingProgressData) => void) => {
  const { on, off } = useWebSocket();

  useEffect(() => {
    on('recordingProgress', callback);
    return () => {
      off('recordingProgress', callback);
    };
  }, [on, off, callback]);
};

// 转录进度监听Hook
export const useTranscriptionProgress = (callback: (data: TranscriptionProgressData) => void) => {
  const { on, off } = useWebSocket();

  useEffect(() => {
    on('transcriptionProgress', callback);
    return () => {
      off('transcriptionProgress', callback);
    };
  }, [on, off, callback]);
};

// 会议纪要生成进度监听Hook
export const useMinutesGenerationProgress = (callback: (data: MinutesGenerationProgressData) => void) => {
  const { on, off } = useWebSocket();

  useEffect(() => {
    on('minutesGenerationProgress', callback);
    return () => {
      off('minutesGenerationProgress', callback);
    };
  }, [on, off, callback]);
};

// AI服务状态监听Hook
export const useAIServiceStatus = (callback: (data: AIServiceStatusData) => void) => {
  const { on, off } = useWebSocket();

  useEffect(() => {
    on('aiServiceStatus', callback);
    return () => {
      off('aiServiceStatus', callback);
    };
  }, [on, off, callback]);
};

// 实时转录Hook
export const useRealTimeTranscription = () => {
  const { on, off } = useWebSocket();
  const wsService = useRef(getWebSocketService());

  const startTranscription = useCallback((recordingId: string, options?: { language?: string; model?: string }) => {
    wsService.current.startTranscription(recordingId, options);
  }, []);

  const onTranscriptionProgress = useCallback((callback: (data: TranscriptionProgressData) => void) => {
    on('transcriptionProgress', callback);
    return () => off('transcriptionProgress', callback);
  }, [on, off]);

  return {
    startTranscription,
    onTranscriptionProgress
  };
};

// 实时录音Hook
export const useRealTimeRecording = () => {
  const { on, off } = useWebSocket();
  const wsService = useRef(getWebSocketService());

  const startRecording = useCallback((recordingId: string, projectId: string) => {
    wsService.current.startRecording(recordingId, projectId);
  }, []);

  const stopRecording = useCallback((recordingId: string) => {
    wsService.current.stopRecording(recordingId);
  }, []);

  const onRecordingProgress = useCallback((callback: (data: RecordingProgressData) => void) => {
    on('recordingProgress', callback);
    return () => off('recordingProgress', callback);
  }, [on, off]);

  return {
    startRecording,
    stopRecording,
    onRecordingProgress
  };
};

export default useWebSocket;