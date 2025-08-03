import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Play,
  Pause,
  Square,
  Save,
  Trash2,
  Volume2,
  Settings,
  Download,
  Upload,
  FileAudio,
  Clock,
  Wifi,
  WifiOff
} from 'lucide-react';
import { useRecordingStore, useProjectStore } from '../store';
import { RecordingState, AudioProcessingState } from '../types';
import { formatDuration, formatFileSize, generateId } from '../lib/utils';
import { toast } from 'sonner';
import { useWebSocket, useRecordingProgress, useTranscriptionProgress } from '../hooks/useWebSocket';
import { recordingApi } from '../services/api';
import type { Recording } from '../types';

const Recording = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const { projects } = useProjectStore();
  const {
    recordings,
    currentRecording,
    recordingState,
    audioProcessingState,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
    saveRecording,
    deleteRecording,
    setCurrentRecording
  } = useRecordingStore();

  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [showSettings, setShowSettings] = useState(false);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>('');
  const [audioQuality, setAudioQuality] = useState<'low' | 'medium' | 'high'>('medium');
  const [autoSave, setAutoSave] = useState(true);
  const [realTimeTranscription, setRealTimeTranscription] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [uploadedRecordingId, setUploadedRecordingId] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const timerRef = useRef<NodeJS.Timeout>();

  const project = projects.find(p => p.id === projectId);

  // WebSocket相关
  const { getConnectionStatus, joinProject, leaveProject } = useWebSocket();

  // 录音进度监听
  const handleRecordingProgress = useCallback((data: any) => {
    console.log('Recording progress:', data);
    if (data.recordingId === uploadedRecordingId) {
      if (data.status === 'COMPLETED') {
        // 录音处理完成，自动开始转录
        setIsTranscribing(true);
      }
    }
  }, [uploadedRecordingId]);

  // 转录进度监听
  const handleTranscriptionProgress = useCallback((data: any) => {
    console.log('Transcription progress:', data);
    if (data.recordingId === uploadedRecordingId) {
      if (data.status === 'PROCESSING') {
        setIsTranscribing(true);
        if (data.result && data.result.text) {
          setRealTimeTranscription(data.result.text);
        }
      } else if (data.status === 'COMPLETED') {
        setIsTranscribing(false);
        if (data.result && data.result.text) {
          setRealTimeTranscription(data.result.text);
        }
        // 转录完成，自动跳转到会议纪要生成页面
        setTimeout(() => {
          navigate(`/minutes/generate/${uploadedRecordingId}`);
        }, 1000);
      } else if (data.status === 'FAILED') {
        setIsTranscribing(false);
        toast.error('转录失败，请重试');
      }
    }
  }, [uploadedRecordingId, navigate]);

  useRecordingProgress(handleRecordingProgress);
  useTranscriptionProgress(handleTranscriptionProgress);

  useEffect(() => {
    // 获取音频设备列表
    navigator.mediaDevices.enumerateDevices()
      .then(devices => {
        const audioInputs = devices.filter(device => device.kind === 'audioinput');
        setAudioDevices(audioInputs);
        if (audioInputs.length > 0 && !selectedDevice) {
          setSelectedDevice(audioInputs[0].deviceId);
        }
      })
      .catch(err => {
        console.error('获取音频设备失败:', err);
        toast.error('无法获取音频设备列表');
      });

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  // WebSocket连接状态监听
  useEffect(() => {
    const checkConnection = () => {
      const status = getConnectionStatus();
      setWsConnected(typeof status === 'boolean' ? status : status.connected);
    };
    
    checkConnection();
    const interval = setInterval(checkConnection, 1000);
    
    return () => clearInterval(interval);
  }, [getConnectionStatus]);

  // 项目加入/离开
  useEffect(() => {
    if (projectId && wsConnected) {
      joinProject(projectId);
      return () => {
        leaveProject(projectId);
      };
    }
  }, [projectId, wsConnected, joinProject, leaveProject]);

  useEffect(() => {
    if (recordingState === 'recording') {
      timerRef.current = setInterval(() => {
        setDuration(prev => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [recordingState]);

  const getAudioConstraints = () => {
    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: selectedDevice ? { exact: selectedDevice } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      }
    };

    // 根据音质设置采样率
    switch (audioQuality) {
      case 'low':
        (constraints.audio as MediaTrackConstraints).sampleRate = 22050;
        break;
      case 'medium':
        (constraints.audio as MediaTrackConstraints).sampleRate = 44100;
        break;
      case 'high':
        (constraints.audio as MediaTrackConstraints).sampleRate = 48000;
        break;
    }

    return constraints;
  };

  const setupAudioVisualization = (stream: MediaStream) => {
    audioContextRef.current = new AudioContext();
    analyserRef.current = audioContextRef.current.createAnalyser();
    const source = audioContextRef.current.createMediaStreamSource(stream);
    source.connect(analyserRef.current);
    
    analyserRef.current.fftSize = 256;
    const bufferLength = analyserRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      if (!canvasRef.current || !analyserRef.current) return;
      
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      analyserRef.current.getByteFrequencyData(dataArray);
      
      ctx.fillStyle = 'rgb(15, 23, 42)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      const barWidth = (canvas.width / bufferLength) * 2.5;
      let barHeight;
      let x = 0;
      
      for (let i = 0; i < bufferLength; i++) {
        barHeight = (dataArray[i] / 255) * canvas.height * 0.8;
        
        const gradient = ctx.createLinearGradient(0, canvas.height - barHeight, 0, canvas.height);
        gradient.addColorStop(0, '#3b82f6');
        gradient.addColorStop(1, '#1d4ed8');
        
        ctx.fillStyle = gradient;
        ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
        
        x += barWidth + 1;
      }
      
      animationRef.current = requestAnimationFrame(draw);
    };
    
    draw();
  };

  const handleStartRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(getAudioConstraints());
      
      const options = {
        mimeType: 'audio/webm;codecs=opus'
      };
      
      mediaRecorderRef.current = new MediaRecorder(stream, options);
      const chunks: BlobPart[] = [];
      
      mediaRecorderRef.current.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };
      
      mediaRecorderRef.current.onstop = async () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const audioUrl = URL.createObjectURL(blob);
        
        const recording: Recording = {
          id: generateId(),
          projectId: projectId || '',
          title: `录音 ${new Date().toLocaleString()}`,
          fileUrl: audioUrl,
          duration,
          createdAt: new Date(),
          updatedAt: new Date(),
          status: 'processing',
          tags: [],
          meetingType: 'general'
        };
        
        setCurrentRecording(recording);
        
        // 上传录音文件到后端进行处理
        try {
          const formData = new FormData();
          formData.append('audio', blob, `recording-${recording.id}.webm`);
          formData.append('title', recording.title);
          if (projectId) {
            formData.append('projectId', projectId);
          }
          
          // 将Blob转换为File对象
          const file = new File([blob], `recording-${recording.id}.webm`, {
            type: 'audio/webm',
            lastModified: Date.now()
          });
          
          const response = await recordingApi.uploadRecording(file, {
            title: recording.title,
            projectId: projectId || undefined
          });
          setUploadedRecordingId(response.data.id);
          
          // 更新录音状态
          const updatedRecording = { ...recording, id: response.data.id, status: 'processing' as const };
          setCurrentRecording(updatedRecording);
          
          if (autoSave) {
            saveRecording(updatedRecording);
          }
          
          toast.success('录音已上传，正在处理中...');
        } catch (error) {
          console.error('Error uploading recording:', error);
          toast.error('录音上传失败');
          // 更新录音状态为失败
          const failedRecording = { ...recording, status: 'failed' as const };
          setCurrentRecording(failedRecording);
          if (autoSave) {
            saveRecording(failedRecording);
          }
        }
        
        // 清理资源
        stream.getTracks().forEach(track => track.stop());
        if (audioContextRef.current) {
          audioContextRef.current.close();
        }
        if (animationRef.current) {
          cancelAnimationFrame(animationRef.current);
        }
      };
      
      setupAudioVisualization(stream);
      mediaRecorderRef.current.start();
      startRecording();
      setDuration(0);
      setRealTimeTranscription(''); // 清空之前的转录内容
      toast.success('开始录音');
      
    } catch (error) {
      console.error('录音启动失败:', error);
      toast.error('录音启动失败，请检查麦克风权限');
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && recordingState === 'recording') {
      mediaRecorderRef.current.stop();
      stopRecording();
      toast.success('录音已停止');
    }
  };

  const handlePauseRecording = () => {
    if (mediaRecorderRef.current && recordingState === 'recording') {
      mediaRecorderRef.current.pause();
      pauseRecording();
      toast.info('录音已暂停');
    }
  };

  const handleResumeRecording = () => {
    if (mediaRecorderRef.current && recordingState === 'paused') {
      mediaRecorderRef.current.resume();
      resumeRecording();
      toast.info('录音已恢复');
    }
  };

  const handleSaveRecording = () => {
    if (currentRecording) {
      saveRecording(currentRecording);
      toast.success('录音保存成功');
      
      // 如果录音已完成处理，自动跳转到会议纪要生成页面
      if (currentRecording.status === 'completed' && uploadedRecordingId) {
        setTimeout(() => {
          navigate(`/minutes/generate/${uploadedRecordingId}`);
        }, 1000);
      }
      
      setCurrentRecording(null);
    }
  };

  const handleDeleteRecording = (id: string) => {
    if (window.confirm('确定要删除这个录音吗？')) {
      deleteRecording(id);
      toast.success('录音删除成功');
    }
  };

  const handleDownloadRecording = (recording: any) => {
    if (recording.audioBlob) {
      const url = URL.createObjectURL(recording.audioBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${recording.title}.${recording.format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('录音下载成功');
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const audioUrl = URL.createObjectURL(file);
      const recording: Recording = {
        id: generateId(),
        projectId: projectId || '',
        title: file.name.replace(/\.[^/.]+$/, ''),
        fileUrl: audioUrl,
        duration: 0, // 需要通过音频元素获取
        createdAt: new Date(),
        updatedAt: new Date(),
        status: 'completed',
        tags: [],
        meetingType: 'general'
      };
      
      setCurrentRecording(recording);
      toast.success('音频文件上传成功');
    }
  };

  const projectRecordings = recordings.filter(r => r.projectId === projectId);

  if (!project) {
    return (
      <div className="p-6 text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">项目未找到</h1>
        <button
          onClick={() => navigate('/projects')}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          返回项目列表
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* 页面头部 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">录音控制台</h1>
          <p className="text-gray-600 mt-1">项目: {project.name}</p>
        </div>
        <div className="flex items-center space-x-3">
          {/* WebSocket连接状态 */}
          <div className="flex items-center gap-2">
            {wsConnected ? (
              <>
                <Wifi className="w-4 h-4 text-green-500" />
                <span className="text-sm text-green-600">已连接</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-red-500" />
                <span className="text-sm text-red-600">未连接</span>
              </>
            )}
          </div>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100"
          >
            <Settings className="w-5 h-5" />
          </button>
          <label className="cursor-pointer">
            <input
              type="file"
              accept="audio/*"
              onChange={handleFileUpload}
              className="hidden"
            />
            <div className="flex items-center px-3 py-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100">
              <Upload className="w-5 h-5 mr-2" />
              上传音频
            </div>
          </label>
        </div>
      </div>

      {/* 录音设置面板 */}
      {showSettings && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
          <h3 className="font-semibold text-gray-900 mb-4">录音设置</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                音频设备
              </label>
              <select
                value={selectedDevice}
                onChange={(e) => setSelectedDevice(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                {audioDevices.map(device => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `设备 ${device.deviceId.slice(0, 8)}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                音频质量
              </label>
              <select
                value={audioQuality}
                onChange={(e) => setAudioQuality(e.target.value as 'low' | 'medium' | 'high')}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="low">低质量 (22kHz)</option>
                <option value="medium">中等质量 (44kHz)</option>
                <option value="high">高质量 (48kHz)</option>
              </select>
            </div>
            <div>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={autoSave}
                  onChange={(e) => setAutoSave(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-gray-700">自动保存录音</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 实时转录显示区域 */}
      {(isTranscribing || realTimeTranscription) && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">实时转录</h2>
            {isTranscribing && (
              <div className="flex items-center space-x-2">
                <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                <span className="text-sm text-blue-600">转录中...</span>
              </div>
            )}
          </div>
          <div className="bg-gray-50 rounded-lg p-4 min-h-[100px] max-h-[200px] overflow-y-auto">
            {realTimeTranscription ? (
              <p className="text-gray-800 leading-relaxed">{realTimeTranscription}</p>
            ) : (
              <p className="text-gray-500 italic">等待转录结果...</p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 录音控制面板 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">录音控制</h2>
          
          {/* 波形显示 */}
          <div className="mb-6">
            <canvas
              ref={canvasRef}
              width={400}
              height={100}
              className="w-full h-24 bg-slate-900 rounded-lg"
            />
          </div>
          
          {/* 录音状态 */}
          <div className="text-center mb-6">
            <div className="text-3xl font-mono text-gray-900 mb-2">
              {formatDuration(duration)}
            </div>
            <div className="flex items-center justify-center space-x-2">
              <div className={`w-3 h-3 rounded-full ${
                recordingState === 'recording' ? 'bg-red-500 animate-pulse' :
                recordingState === 'paused' ? 'bg-yellow-500' :
                'bg-gray-300'
              }`} />
              <span className="text-sm text-gray-600">
                {recordingState === 'recording' ? '录音中' :
                 recordingState === 'paused' ? '已暂停' :
                 '待录音'}
              </span>
            </div>
          </div>
          
          {/* 控制按钮 */}
          <div className="flex justify-center space-x-4">
            {recordingState === 'idle' && (
              <button
                onClick={handleStartRecording}
                className="flex items-center px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
              >
                <Mic className="w-5 h-5 mr-2" />
                开始录音
              </button>
            )}
            
            {recordingState === 'recording' && (
              <>
                <button
                  onClick={handlePauseRecording}
                  className="flex items-center px-4 py-3 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors"
                >
                  <Pause className="w-5 h-5 mr-2" />
                  暂停
                </button>
                <button
                  onClick={handleStopRecording}
                  className="flex items-center px-4 py-3 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
                >
                  <Square className="w-5 h-5 mr-2" />
                  停止
                </button>
              </>
            )}
            
            {recordingState === 'paused' && (
              <>
                <button
                  onClick={handleResumeRecording}
                  className="flex items-center px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                >
                  <Play className="w-5 h-5 mr-2" />
                  继续
                </button>
                <button
                  onClick={handleStopRecording}
                  className="flex items-center px-4 py-3 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
                >
                  <Square className="w-5 h-5 mr-2" />
                  停止
                </button>
              </>
            )}
          </div>
          
          {/* 当前录音操作 */}
          {currentRecording && (
            <div className="mt-6 pt-6 border-t border-gray-200">
              <h3 className="font-medium text-gray-900 mb-3">当前录音</h3>
              <div className="bg-gray-50 rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-medium text-gray-900">{currentRecording.title}</span>
                  <span className="text-sm text-gray-500">
                    {formatFileSize(0)}
                  </span>
                </div>
                <div className="flex items-center space-x-3">
                  {!autoSave && (
                    <button
                      onClick={handleSaveRecording}
                      className="flex items-center px-3 py-1 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
                    >
                      <Save className="w-4 h-4 mr-1" />
                      保存
                    </button>
                  )}
                  <button
                    onClick={() => handleDownloadRecording(currentRecording)}
                    className="flex items-center px-3 py-1 bg-gray-600 text-white text-sm rounded hover:bg-gray-700"
                  >
                    <Download className="w-4 h-4 mr-1" />
                    下载
                  </button>
                  <button
                    onClick={() => {
                      if (uploadedRecordingId) {
                        navigate(`/minutes/generate/${uploadedRecordingId}`);
                      } else {
                        toast.error('请先完成录音上传');
                      }
                    }}
                    className="flex items-center px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={!uploadedRecordingId}
                  >
                    生成纪要
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        
        {/* 录音历史 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">录音历史</h2>
          
          {projectRecordings.length > 0 ? (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {projectRecordings.map((recording) => (
                <div key={recording.id} className="border border-gray-200 rounded-lg p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="font-medium text-gray-900 mb-1">{recording.title}</h3>
                      <div className="flex items-center space-x-4 text-sm text-gray-500">
                        <div className="flex items-center space-x-1">
                          <Clock className="w-4 h-4" />
                          <span>{formatDuration(recording.duration)}</span>
                        </div>
                        <div className="flex items-center space-x-1">
                          <FileAudio className="w-4 h-4" />
                          <span>{formatFileSize(0)}</span>
                        </div>
                        <span>{recording.createdAt.toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2 ml-4">
                      <button
                        onClick={() => handleDownloadRecording(recording)}
                        className="p-1 text-gray-400 hover:text-gray-600 rounded"
                        title="下载"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => navigate(`/minutes/generate/${recording.id}`)}
                        className="p-1 text-purple-600 hover:text-purple-700 rounded"
                        title="生成纪要"
                      >
                        <FileAudio className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteRecording(recording.id)}
                        className="p-1 text-red-600 hover:text-red-800 rounded"
                        title="删除"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  
                  {/* 音频播放器 */}
                  <audio
                    controls
                    src={recording.fileUrl}
                    className="w-full mt-3"
                    preload="metadata"
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <FileAudio className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">暂无录音记录</p>
              <p className="text-sm text-gray-400 mt-1">开始录音或上传音频文件</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Recording;