import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Play,
  Pause,
  RotateCcw,
  Save,
  Download,
  Edit,
  Eye,
  MessageSquare,
  Clock,
  User,
  CheckCircle,
  AlertCircle,
  Loader,
  Volume2,
  VolumeX,
  SkipBack,
  SkipForward,
  Wand2,
  FileText,
  History,
  GitCompare,
  Upload,
  Mic
} from 'lucide-react';
import { useRecordingStore, useMeetingMinutesStore, useProjectStore } from '../store';
import { MeetingMinutes, MinutesVersion, Comment } from '../types';
import { formatDuration, formatRelativeTime, generateId } from '../lib/utils';
import { toast } from 'sonner';
import { useAIProcessing, useAudioValidation } from '../hooks/useAI';

const MinutesGenerate = () => {
  const { recordingId } = useParams<{ recordingId: string }>();
  const navigate = useNavigate();
  const { recordings } = useRecordingStore();
  const { projects } = useProjectStore();
  const {
    meetingMinutes,
    addMeetingMinutes,
    updateMeetingMinutes,
    // addVersion,
    addComment
  } = useMeetingMinutesStore();

  // AI处理相关
  const { transcription, minutesGeneration, processAudioFile, resetAll } = useAIProcessing();
  const { validateAudioFile } = useAudioValidation();

  const [isGenerating, setIsGenerating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [compareVersion, setCompareVersion] = useState<string>('');
  const [currentMinutes, setCurrentMinutes] = useState<MeetingMinutes | null>(null);
  const [editContent, setEditContent] = useState('');
  const [newComment, setNewComment] = useState('');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [processingStep, setProcessingStep] = useState<'idle' | 'transcribing' | 'generating' | 'completed'>('idle');
  
  // 音频播放控制
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  
  const audioRef = useRef<HTMLAudioElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const recording = recordings.find(r => r.id === recordingId);
  const project = recording ? projects.find(p => p.id === recording.projectId) : null;
  const minutes = meetingMinutes.find(m => m.recordingId === recordingId);

  useEffect(() => {
    if (minutes) {
      setCurrentMinutes(minutes);
      setEditContent(minutes.content);
      if (minutes.versions.length > 0) {
        setSelectedVersion(minutes.versions[0].id);
      }
    }
  }, [minutes]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);
    const updateDuration = () => setDuration(audio.duration);
    const handleEnded = () => setIsPlaying(false);

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [recording]);

  // 处理文件上传
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const validation = validateAudioFile(file);
    if (!validation.isValid) {
      toast.error(validation.error);
      return;
    }

    setUploadedFile(file);
    toast.success('音频文件上传成功');
  };
  
  // AI处理进度显示
  const getProcessingStepText = () => {
    switch (processingStep) {
      case 'transcribing':
        return '正在转录音频内容...';
      case 'generating':
        return '正在生成会议纪要...';
      case 'completed':
        return '处理完成';
      default:
        return '准备开始处理';
    }
  };

  // 使用AI生成会议纪要
  const handleGenerateMinutes = async () => {
    if (!recording && !uploadedFile) {
      toast.error('请先选择录音文件');
      return;
    }
    
    setIsGenerating(true);
    setProcessingStep('transcribing');
    resetAll();
    
    try {
      let audioFile: File;
      let meetingTitle: string;
      let meetingType: string;
      let participants: string[];
      
      if (uploadedFile) {
        // 使用上传的文件
        audioFile = uploadedFile;
        meetingTitle = uploadedFile.name.replace(/\.[^/.]+$/, '');
        meetingType = 'general';
        participants = ['用户'];
      } else if (recording) {
        // 使用现有录音（需要从URL创建File对象）
        const response = await fetch(recording.fileUrl);
        const blob = await response.blob();
        audioFile = new File([blob], `${recording.title}.mp3`, { type: 'audio/mpeg' });
        meetingTitle = recording.title;
        meetingType = recording.meetingType || 'general';
        participants = project?.members?.map(member => member.name) || ['用户'];
      } else {
        throw new Error('没有可用的音频文件');
      }
      
      setProcessingStep('generating');
      
      // 使用AI服务处理音频文件
      const result = await processAudioFile({
        audioFile,
        meetingTitle,
        meetingType,
        participants
      });
      
      setProcessingStep('completed');
      
      // 创建会议纪要记录
      const newMinutes: MeetingMinutes = {
        id: generateId(),
        recordingId: recording?.id || generateId(),
        projectId: recording?.projectId || 'default',
        title: `${meetingTitle} - 会议纪要`,
        content: result.minutes.content,
        summary: result.minutes.summary || '会议纪要摘要',
        aiGeneratedContent: result.minutes.content,
        editedContent: result.minutes.content,
        status: 'draft' as const,
        tags: [],
        comments: [],
        versions: [{
          id: generateId(),
          content: result.minutes.content,
          summary: 'AI自动生成的初始版本',
          createdAt: new Date(),
          createdBy: 'AI助手',
          author: 'AI助手',
          changes: [],
          comments: []
        }],
        requirements: [],
        createdAt: new Date(),
        updatedAt: new Date()
      };
      
      addMeetingMinutes(newMinutes);
      setCurrentMinutes(newMinutes);
      setEditContent(result.minutes.content);
      setSelectedVersion(newMinutes.versions[0].id);
      toast.success('会议纪要生成成功');
      
    } catch (error) {
      console.error('生成会议纪要失败:', error);
      toast.error(`生成会议纪要失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setIsGenerating(false);
      setProcessingStep('idle');
    }
  };

  const handleSaveEdit = () => {
    if (!currentMinutes) return;
    
    const changes: any[] = [
      {
        id: generateId(),
        type: 'modification',
        originalText: currentMinutes.content,
        newText: editContent,
        position: 0,
        timestamp: Date.now(),
        reason: '手动编辑内容'
      }
    ];
    
    const newVersion: MinutesVersion = {
      id: generateId(),
      content: editContent,
      summary: '手动编辑版本',
      createdAt: new Date(),
      createdBy: '用户',
      author: '用户',
      changes,
      comments: []
    };
    
    const updatedMinutes = {
      ...currentMinutes,
      content: editContent,
      updatedAt: new Date()
    };
    
    updateMeetingMinutes(currentMinutes.id, updatedMinutes);
    // addVersion(currentMinutes.id, newVersion);
    setCurrentMinutes(updatedMinutes);
    setIsEditing(false);
    setSelectedVersion(newVersion.id);
    toast.success('保存成功');
  };

  const handleAddComment = () => {
    if (!currentMinutes || !newComment.trim()) return;
    
    const comment: Comment = {
      id: generateId(),
      content: newComment,
      author: '用户',
      createdAt: new Date(),
      position: 0,
      resolved: false
    };
    
    addComment(currentMinutes.id, comment);
    setNewComment('');
    toast.success('评论添加成功');
  };

  const handlePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    
    if (isPlaying) {
      audio.pause();
    } else {
      audio.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    
    audio.currentTime = time;
    setCurrentTime(time);
  };

  const handleVolumeChange = (newVolume: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    
    audio.volume = newVolume;
    setVolume(newVolume);
    setIsMuted(newVolume === 0);
  };

  const handlePlaybackRateChange = (rate: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    
    audio.playbackRate = rate;
    setPlaybackRate(rate);
  };

  const handleDownload = () => {
    if (!currentMinutes) return;
    
    const blob = new Blob([currentMinutes.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentMinutes.title}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('会议纪要下载成功');
  };

  // 如果没有录音且没有上传文件，显示上传界面
  if (!recording && !uploadedFile) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900 mb-2">会议纪要生成</h1>
          <p className="text-gray-600">上传音频文件或选择已有录音来生成会议纪要</p>
        </div>
        
        {/* 文件上传区域 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <div className="text-center">
            <Upload className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-gray-900 mb-2">上传音频文件</h2>
            <p className="text-gray-600 mb-6">
              支持 MP3、WAV、M4A、AAC、OGG、WebM 格式，最大 100MB
            </p>
            
            <label className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 cursor-pointer transition-colors">
              <Upload className="w-5 h-5 mr-2" />
              选择文件
              <input
                type="file"
                accept="audio/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            
            <div className="mt-6 pt-6 border-t border-gray-200">
              <button
                onClick={() => navigate('/history')}
                className="text-blue-600 hover:text-blue-700 font-medium"
              >
                或者从历史记录中选择录音
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* 页面头部 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">会议纪要生成</h1>
          <p className="text-gray-600 mt-1">
            {recording ? (
              `录音: ${recording.title} | 项目: ${project?.name || '未知项目'}`
            ) : uploadedFile ? (
              `文件: ${uploadedFile.name}`
            ) : (
              '请选择音频文件'
            )}
          </p>
        </div>
        <div className="flex items-center space-x-3">
          {currentMinutes && (
            <>
              <button
                onClick={() => setShowVersions(!showVersions)}
                className="flex items-center px-3 py-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100"
              >
                <History className="w-5 h-5 mr-2" />
                版本历史
              </button>
              <button
                onClick={() => setShowComments(!showComments)}
                className="flex items-center px-3 py-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100"
              >
                <MessageSquare className="w-5 h-5 mr-2" />
                评论 ({currentMinutes.comments.length})
              </button>
              <button
                onClick={handleDownload}
                className="flex items-center px-3 py-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100"
              >
                <Download className="w-5 h-5 mr-2" />
                下载
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 音频播放器 */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 sticky top-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">音频播放</h2>
            
            {/* 音频元素 */}
            <audio
              ref={audioRef}
              src={recording?.fileUrl || (uploadedFile ? URL.createObjectURL(uploadedFile) : '')}
              preload="metadata"
            />
            
            {/* 播放进度 */}
            <div className="mb-4">
              <div className="flex items-center justify-between text-sm text-gray-500 mb-2">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
              <div className="relative">
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  value={currentTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                />
              </div>
            </div>
            
            {/* 播放控制 */}
            <div className="flex items-center justify-center space-x-4 mb-4">
              <button
                onClick={() => handleSeek(Math.max(0, currentTime - 10))}
                className="p-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100"
              >
                <SkipBack className="w-5 h-5" />
              </button>
              <button
                onClick={handlePlayPause}
                className="p-3 bg-blue-600 text-white rounded-full hover:bg-blue-700 transition-colors"
              >
                {isPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6" />}
              </button>
              <button
                onClick={() => handleSeek(Math.min(duration, currentTime + 10))}
                className="p-2 text-gray-600 hover:text-gray-900 rounded-lg hover:bg-gray-100"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            </div>
            
            {/* 音量和播放速度 */}
            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className="p-1 text-gray-600 hover:text-gray-900"
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="flex-1 h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                />
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-sm text-gray-600 w-12">速度:</span>
                <select
                  value={playbackRate}
                  onChange={(e) => handlePlaybackRateChange(Number(e.target.value))}
                  className="flex-1 px-2 py-1 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-blue-500"
                >
                  <option value={0.5}>0.5x</option>
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2x</option>
                </select>
              </div>
            </div>
            
            {/* 录音信息 */}
            <div className="mt-6 pt-6 border-t border-gray-200">
              <h3 className="font-medium text-gray-900 mb-3">音频信息</h3>
              <div className="space-y-2 text-sm text-gray-600">
                <div className="flex justify-between">
                  <span>时长:</span>
                  <span>{recording ? formatDuration(recording.duration) : formatDuration(duration)}</span>
                </div>
                <div className="flex justify-between">
                  <span>大小:</span>
                  <span>
                    {recording ? '0 MB' : uploadedFile ? `${(uploadedFile.size / 1024 / 1024).toFixed(2)} MB` : '0 MB'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>格式:</span>
                  <span>
                    {recording ? 'MP3' : uploadedFile ? uploadedFile.type.split('/')[1].toUpperCase() : 'MP3'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>创建时间:</span>
                  <span>
                    {recording ? recording.createdAt.toLocaleDateString() : new Date().toLocaleDateString()}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        
        {/* 会议纪要内容 */}
        <div className="lg:col-span-2">
          {!currentMinutes ? (
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
              <Wand2 className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <h2 className="text-xl font-semibold text-gray-900 mb-2">生成会议纪要</h2>
              <p className="text-gray-600 mb-6">
                使用AI技术自动分析录音内容，生成结构化的会议纪要
              </p>
              <button
                onClick={handleGenerateMinutes}
                disabled={isGenerating}
                className="inline-flex items-center px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isGenerating ? (
                  <>
                    <Loader className="w-5 h-5 mr-2 animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-5 h-5 mr-2" />
                    开始生成
                  </>
                )}
              </button>
              
              {isGenerating && (
                <div className="mt-6">
                  <div className="bg-blue-50 rounded-lg p-4">
                    <div className="flex items-center space-x-3">
                      <Loader className="w-5 h-5 text-blue-600 animate-spin" />
                      <div className="text-left">
                        <p className="text-sm font-medium text-blue-900">{getProcessingStepText()}</p>
                        <p className="text-xs text-blue-700">这可能需要几分钟时间，请耐心等待</p>
                      </div>
                    </div>
                    
                    {/* 处理步骤进度条 */}
                    <div className="mt-4">
                      <div className="flex items-center space-x-2 text-xs text-blue-700">
                        <div className={`w-2 h-2 rounded-full ${
                          processingStep === 'transcribing' || processingStep === 'generating' || processingStep === 'completed'
                            ? 'bg-blue-600' : 'bg-blue-300'
                        }`} />
                        <span>音频转录</span>
                        <div className={`w-2 h-2 rounded-full ${
                          processingStep === 'generating' || processingStep === 'completed'
                            ? 'bg-blue-600' : 'bg-blue-300'
                        }`} />
                        <span>生成纪要</span>
                        <div className={`w-2 h-2 rounded-full ${
                          processingStep === 'completed' ? 'bg-green-600' : 'bg-blue-300'
                        }`} />
                        <span>完成</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow-sm border border-gray-200">
              {/* 纪要头部 */}
              <div className="p-6 border-b border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">{currentMinutes.title}</h2>
                    <p className="text-sm text-gray-600 mt-1">
                      创建于 {formatRelativeTime(currentMinutes.createdAt)} | 
                      最后更新 {formatRelativeTime(currentMinutes.updatedAt)}
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                      currentMinutes.status === 'draft' ? 'bg-yellow-100 text-yellow-800' :
                      currentMinutes.status === 'reviewing' ? 'bg-blue-100 text-blue-800' :
                      'bg-green-100 text-green-800'
                    }`}>
                      {currentMinutes.status === 'draft' ? '草稿' :
                       currentMinutes.status === 'reviewing' ? '审核中' : '已发布'}
                    </span>
                    <button
                      onClick={() => setIsEditing(!isEditing)}
                      className={`flex items-center px-3 py-2 rounded-lg transition-colors ${
                        isEditing
                          ? 'bg-green-600 text-white hover:bg-green-700'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      {isEditing ? (
                        <>
                          <CheckCircle className="w-4 h-4 mr-2" />
                          保存
                        </>
                      ) : (
                        <>
                          <Edit className="w-4 h-4 mr-2" />
                          编辑
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
              
              {/* 纪要内容 */}
              <div className="p-6">
                {isEditing ? (
                  <div className="space-y-4">
                    <textarea
                      ref={editorRef}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full h-96 p-4 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono text-sm"
                      placeholder="编辑会议纪要内容..."
                    />
                    <div className="flex justify-end space-x-3">
                      <button
                        onClick={() => {
                          setIsEditing(false);
                          setEditContent(currentMinutes.content);
                        }}
                        className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                      >
                        取消
                      </button>
                      <button
                        onClick={handleSaveEdit}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                      >
                        保存更改
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="prose max-w-none">
                    <pre className="whitespace-pre-wrap font-sans text-gray-900 leading-relaxed">
                      {currentMinutes.content}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      
      {/* 版本历史侧边栏 */}
      {showVersions && currentMinutes && (
        <div className="fixed inset-y-0 right-0 w-96 bg-white shadow-xl border-l border-gray-200 z-50 overflow-y-auto">
          <div className="p-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-semibold text-gray-900">版本历史</h3>
              <button
                onClick={() => setShowVersions(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
              >
                ×
              </button>
            </div>
            
            <div className="space-y-4">
              {currentMinutes.versions.map((version, index) => (
                <div
                  key={version.id}
                  className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                    selectedVersion === version.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                  onClick={() => setSelectedVersion(version.id)}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-gray-900">
                      版本 {currentMinutes.versions.length - index}
                    </span>
                    <span className="text-xs text-gray-500">
                      {formatRelativeTime(version.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 mb-2">{version.summary}</p>
                  <div className="flex items-center space-x-2 text-xs text-gray-500">
                    <User className="w-3 h-3" />
                    <span>{version.createdBy}</span>
                  </div>
                </div>
              ))}
            </div>
            
            {currentMinutes.versions.length > 1 && (
              <div className="mt-6 pt-6 border-t border-gray-200">
                <h4 className="font-medium text-gray-900 mb-3">版本对比</h4>
                <div className="space-y-3">
                  <select
                    value={compareVersion}
                    onChange={(e) => setCompareVersion(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">选择对比版本</option>
                    {currentMinutes.versions.map((version, index) => (
                      <option key={version.id} value={version.id}>
                        版本 {currentMinutes.versions.length - index} - {version.createdBy}
                      </option>
                    ))}
                  </select>
                  {compareVersion && (
                    <button className="w-full flex items-center justify-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
                      <GitCompare className="w-4 h-4 mr-2" />
                      查看差异
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      
      {/* 评论侧边栏 */}
      {showComments && currentMinutes && (
        <div className="fixed inset-y-0 right-0 w-96 bg-white shadow-xl border-l border-gray-200 z-50 overflow-y-auto">
          <div className="p-6">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-semibold text-gray-900">评论</h3>
              <button
                onClick={() => setShowComments(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
              >
                ×
              </button>
            </div>
            
            {/* 添加评论 */}
            <div className="mb-6">
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="添加评论..."
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                rows={3}
              />
              <button
                onClick={handleAddComment}
                disabled={!newComment.trim()}
                className="mt-2 w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                添加评论
              </button>
            </div>
            
            {/* 评论列表 */}
            <div className="space-y-4">
              {currentMinutes.comments.length > 0 ? (
                currentMinutes.comments.map((comment) => (
                  <div key={comment.id} className="p-4 border border-gray-200 rounded-lg">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center space-x-2">
                        <User className="w-4 h-4 text-gray-500" />
                        <span className="font-medium text-gray-900">{comment.author}</span>
                      </div>
                      <span className="text-xs text-gray-500">
                        {formatRelativeTime(comment.createdAt)}
                      </span>
                    </div>
                    <p className="text-gray-700 text-sm">{comment.content}</p>
                    {!comment.resolved && (
                      <button className="mt-2 text-xs text-blue-600 hover:text-blue-800">
                        标记为已解决
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-center py-8">
                  <MessageSquare className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500">暂无评论</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MinutesGenerate;