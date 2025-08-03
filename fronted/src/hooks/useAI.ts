import { useState, useCallback } from 'react';
import { 
  getAIService, 
  TranscriptionRequest, 
  TranscriptionResponse,
  MinutesGenerationRequest,
  MinutesGenerationResponse 
} from '../services/aiService';
import { useNotificationStore } from '../store';

// AI处理状态
export type AIProcessingState = 'idle' | 'processing' | 'completed' | 'error';

// 语音转文字Hook
export const useTranscription = () => {
  const [state, setState] = useState<AIProcessingState>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<TranscriptionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { addNotification } = useNotificationStore();
  
  const transcribe = useCallback(async (request: TranscriptionRequest) => {
    try {
      setState('processing');
      setProgress(0);
      setError(null);
      
      // 模拟进度更新
      const progressInterval = setInterval(() => {
        setProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval);
            return 90;
          }
          return prev + 10;
        });
      }, 500);
      
      const aiService = getAIService();
      const response = await aiService.transcribeAudio(request);
      
      clearInterval(progressInterval);
      setProgress(100);
      setResult(response);
      setState('completed');
      
      addNotification({
        type: 'success',
        title: '转录完成',
        message: '音频转文字处理完成'
      });
      
      return response;
    } catch (err) {
      setState('error');
      const errorMessage = err instanceof Error ? err.message : '转录失败';
      setError(errorMessage);
      
      addNotification({
        type: 'error',
        title: '转录失败',
        message: errorMessage
      });
      
      throw err;
    }
  }, [addNotification]);
  
  const reset = useCallback(() => {
    setState('idle');
    setProgress(0);
    setResult(null);
    setError(null);
  }, []);
  
  return {
    state,
    progress,
    result,
    error,
    transcribe,
    reset
  };
};

// 会议纪要生成Hook
export const useMinutesGeneration = () => {
  const [state, setState] = useState<AIProcessingState>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<MinutesGenerationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { addNotification } = useNotificationStore();
  
  const generateMinutes = useCallback(async (request: MinutesGenerationRequest) => {
    try {
      setState('processing');
      setProgress(0);
      setError(null);
      
      // 模拟进度更新
      const progressInterval = setInterval(() => {
        setProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval);
            return 90;
          }
          return prev + 15;
        });
      }, 800);
      
      const aiService = getAIService();
      const response = await aiService.generateMeetingMinutes(request);
      
      clearInterval(progressInterval);
      setProgress(100);
      setResult(response);
      setState('completed');
      
      addNotification({
        type: 'success',
        title: '纪要生成完成',
        message: '会议纪要已成功生成'
      });
      
      return response;
    } catch (err) {
      setState('error');
      const errorMessage = err instanceof Error ? err.message : '纪要生成失败';
      setError(errorMessage);
      
      addNotification({
        type: 'error',
        title: '纪要生成失败',
        message: errorMessage
      });
      
      throw err;
    }
  }, [addNotification]);
  
  const reset = useCallback(() => {
    setState('idle');
    setProgress(0);
    setResult(null);
    setError(null);
  }, []);
  
  return {
    state,
    progress,
    result,
    error,
    generateMinutes,
    reset
  };
};

// AI服务状态检查Hook
export const useAIServiceStatus = () => {
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<{
    whisperAvailable: boolean;
    ollamaAvailable: boolean;
    errors: string[];
  } | null>(null);
  
  const checkStatus = useCallback(async () => {
    try {
      setChecking(true);
      const aiService = getAIService();
      const result = await aiService.checkServiceAvailability();
      setStatus(result);
      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '服务检查失败';
      setStatus({
        whisperAvailable: false,
        ollamaAvailable: false,
        errors: [errorMessage]
      });
      throw error;
    } finally {
      setChecking(false);
    }
  }, []);
  
  return {
    checking,
    status,
    checkStatus
  };
};

// 综合AI处理Hook
export const useAIProcessing = () => {
  const transcription = useTranscription();
  const minutesGeneration = useMinutesGeneration();
  const serviceStatus = useAIServiceStatus();
  
  // 完整的音频处理流程：转录 + 生成纪要
  const processAudioFile = useCallback(async ({
    audioFile,
    meetingTitle,
    meetingType,
    participants,
    language = 'zh'
  }: {
    audioFile: File;
    meetingTitle: string;
    meetingType: string;
    participants: string[];
    language?: string;
  }) => {
    try {
      // 第一步：语音转文字
      const transcriptionResult = await transcription.transcribe({
        audioFile,
        language
      });
      
      // 第二步：生成会议纪要
      const minutesResult = await minutesGeneration.generateMinutes({
        transcription: transcriptionResult.text,
        meetingTitle,
        meetingType,
        participants
      });
      
      return {
        transcription: transcriptionResult,
        minutes: minutesResult
      };
    } catch (error) {
      throw error;
    }
  }, [transcription, minutesGeneration]);
  
  const resetAll = useCallback(() => {
    transcription.reset();
    minutesGeneration.reset();
  }, [transcription, minutesGeneration]);
  
  return {
    transcription,
    minutesGeneration,
    serviceStatus,
    processAudioFile,
    resetAll
  };
};

// 音频文件验证Hook
export const useAudioValidation = () => {
  const validateAudioFile = useCallback((file: File): {
    isValid: boolean;
    error?: string;
  } => {
    // 检查文件类型
    const supportedTypes = [
      'audio/mp3',
      'audio/mpeg',
      'audio/wav',
      'audio/m4a',
      'audio/aac',
      'audio/ogg',
      'audio/webm'
    ];
    
    if (!supportedTypes.includes(file.type)) {
      return {
        isValid: false,
        error: '不支持的音频格式，请使用 MP3、WAV、M4A、AAC、OGG 或 WebM 格式'
      };
    }
    
    // 检查文件大小 (限制为 100MB)
    const maxSize = 100 * 1024 * 1024; // 100MB
    if (file.size > maxSize) {
      return {
        isValid: false,
        error: '文件大小超过限制，请选择小于 100MB 的音频文件'
      };
    }
    
    return { isValid: true };
  }, []);
  
  return { validateAudioFile };
};

// 音频时长获取Hook
export const useAudioDuration = () => {
  const [duration, setDuration] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  
  const getDuration = useCallback((file: File): Promise<number> => {
    return new Promise((resolve, reject) => {
      setLoading(true);
      
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      
      audio.addEventListener('loadedmetadata', () => {
        const audioDuration = audio.duration;
        setDuration(audioDuration);
        setLoading(false);
        URL.revokeObjectURL(url);
        resolve(audioDuration);
      });
      
      audio.addEventListener('error', () => {
        setLoading(false);
        URL.revokeObjectURL(url);
        reject(new Error('无法获取音频时长'));
      });
      
      audio.src = url;
    });
  }, []);
  
  return {
    duration,
    loading,
    getDuration
  };
};