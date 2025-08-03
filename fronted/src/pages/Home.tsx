import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Mic,
  Square,
  Play,
  Pause,
  FolderOpen,
  Clock,
  FileText,
  TrendingUp,
  Users,
  Calendar
} from 'lucide-react';
import { useRecordingStore, useProjectStore, useMeetingMinutesStore } from '../store';
import { formatDuration } from '../lib/utils';

const Home = () => {
  const navigate = useNavigate();
  const { recordingState, setRecordingState } = useRecordingStore();
  const { projects, fetchProjects, loading: projectsLoading } = useProjectStore();
  const { meetingMinutes, fetchAllMeetingMinutes, loading: minutesLoading } = useMeetingMinutesStore();
  const [currentTime, setCurrentTime] = useState(new Date());

  // 更新当前时间
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 加载数据
  useEffect(() => {
    fetchProjects();
    fetchAllMeetingMinutes();
  }, [fetchProjects, fetchAllMeetingMinutes]);

  // 录音计时器
  // 移除计时器逻辑，因为 RecordingState 是字符串类型
  // useEffect(() => {
  //   let interval: NodeJS.Timeout;
  //   if (recordingState === 'recording') {
  //     interval = setInterval(() => {
  //       // 计时器逻辑
  //     }, 1000);
  //   }
  //   return () => clearInterval(interval);
  // }, [recordingState]);

  const handleStartRecording = () => {
    if ((projects || []).length === 0) {
      // 如果没有项目，先跳转到项目创建
      navigate('/projects');
      return;
    }
    setRecordingState('recording');
    navigate('/recording');
  };

  const handlePauseRecording = () => {
    setRecordingState(recordingState === 'paused' ? 'recording' : 'paused');
  };

  const handleStopRecording = () => {
    setRecordingState('stopped');
  };

  // 获取最近的录音和纪要
  const recentMinutes = (meetingMinutes || [])
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 3);

  const stats = [
    {
      name: '项目总数',
      value: (projects || []).length,
      icon: FolderOpen,
      color: 'bg-blue-500',
    },
    {
      name: '会议纪要',
      value: (meetingMinutes || []).length,
      icon: FileText,
      color: 'bg-green-500',
    },
    {
      name: '本月会议',
      value: (meetingMinutes || []).filter(m => {
        const date = new Date(m.createdAt);
        const now = new Date();
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      }).length,
      icon: Calendar,
      color: 'bg-purple-500',
    },
    {
      name: '活跃项目',
      value: (projects || []).filter(p => p.status === 'active').length,
      icon: TrendingUp,
      color: 'bg-orange-500',
    },
  ];

  // 显示加载状态
  if (projectsLoading || minutesLoading) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* 欢迎区域 */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          欢迎使用录音会议纪要工具
        </h1>
        <p className="text-gray-600">
          {currentTime.toLocaleString('zh-CN', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'long',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 录音控制面板 */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-6">录音控制</h2>
            
            <div className="flex flex-col items-center space-y-6">
              {/* 录音状态显示 */}
              <div className="text-center">
                {recordingState === 'recording' || recordingState === 'paused' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-center space-x-2">
                      <div className={`w-3 h-3 rounded-full ${
                        recordingState === 'paused' ? 'bg-yellow-500' : 'bg-red-500 animate-pulse'
                      }`} />
                      <span className="text-lg font-medium text-gray-900">
                        {recordingState === 'paused' ? '录音已暂停' : '正在录音'}
                      </span>
                    </div>
                    <div className="text-3xl font-mono text-blue-600">
                      00:00:00
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-lg font-medium text-gray-500">准备开始录音</div>
                    <div className="text-sm text-gray-400">点击下方按钮开始录制会议</div>
                  </div>
                )}
              </div>

              {/* 录音控制按钮 */}
              <div className="flex items-center space-x-4">
                {recordingState === 'idle' || recordingState === 'stopped' ? (
                  <button
                    onClick={handleStartRecording}
                    className="w-16 h-16 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center transition-colors shadow-lg"
                  >
                    <Mic className="w-8 h-8" />
                  </button>
                ) : (
                  <>
                    <button
                      onClick={handlePauseRecording}
                      className="w-12 h-12 bg-yellow-500 hover:bg-yellow-600 text-white rounded-full flex items-center justify-center transition-colors"
                    >
                      {recordingState === 'paused' ? (
                        <Play className="w-6 h-6" />
                      ) : (
                        <Pause className="w-6 h-6" />
                      )}
                    </button>
                    <button
                      onClick={handleStopRecording}
                      className="w-12 h-12 bg-gray-500 hover:bg-gray-600 text-white rounded-full flex items-center justify-center transition-colors"
                    >
                      <Square className="w-6 h-6" />
                    </button>
                  </>
                )}
              </div>

              {/* 快速操作 */}
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/projects"
                  className="px-4 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium"
                >
                  管理项目
                </Link>
                <Link
                  to="/history"
                  className="px-4 py-2 bg-gray-50 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors text-sm font-medium"
                >
                  查看历史
                </Link>
                <Link
                  to="/timeline"
                  className="px-4 py-2 bg-purple-50 text-purple-700 rounded-lg hover:bg-purple-100 transition-colors text-sm font-medium"
                >
                  项目时间线
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* 统计信息 */}
        <div className="space-y-6">
          {/* 数据统计 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">数据概览</h3>
            <div className="grid grid-cols-2 gap-4">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.name} className="text-center">
                    <div className={`w-12 h-12 ${stat.color} rounded-lg flex items-center justify-center mx-auto mb-2`}>
                      <Icon className="w-6 h-6 text-white" />
                    </div>
                    <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
                    <div className="text-sm text-gray-500">{stat.name}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 最近会议纪要 */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">最近纪要</h3>
              <Link
                to="/history"
                className="text-sm text-blue-600 hover:text-blue-700"
              >
                查看全部
              </Link>
            </div>
            
            {recentMinutes.length > 0 ? (
              <div className="space-y-3">
                {recentMinutes.map((minutes) => (
                  <Link
                    key={minutes.id}
                    to={`/minutes/edit/${minutes.id}`}
                    className="block p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                  >
                    <div className="font-medium text-gray-900 text-sm truncate">
                      {minutes.title}
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {new Date(minutes.createdAt).toLocaleDateString('zh-CN')}
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 text-sm">暂无会议纪要</p>
                <p className="text-gray-400 text-xs mt-1">开始录音来创建第一个纪要</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;