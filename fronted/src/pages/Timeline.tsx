import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Filter,
  Search,
  Mic,
  FileText,
  GitBranch,
  Flag,
  User,
  Tag,
  ChevronDown,
  ChevronUp,
  Eye,
  Download,
  Share2
} from 'lucide-react';
import {
  useProjectStore,
  useRecordingStore,
  useMeetingMinutesStore,
  useRequirementStore
} from '../store';
import { formatRelativeTime, formatDuration } from '../lib/utils';

type TimelineEventType = 'meeting' | 'requirement_change' | 'milestone' | 'decision';

interface TimelineEvent {
  id: string;
  projectId: string;
  type: TimelineEventType;
  title: string;
  description: string;
  timestamp: Date;
  relatedIds: string[];
  importance: 'low' | 'medium' | 'high';
  tags: string[];
}

const Timeline = () => {
  const { projectId } = useParams<{ projectId?: string }>();
  const { projects, currentProject } = useProjectStore();
  const { recordings } = useRecordingStore();
  const { meetingMinutes } = useMeetingMinutesStore();
  const { requirements } = useRequirementStore();

  const [timeRange, setTimeRange] = useState<'week' | 'month' | 'quarter' | 'year'>('month');
  const [searchQuery, setSearchQuery] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState<TimelineEventType | 'all'>('all');
  const [expandedEvents, setExpandedEvents] = useState<Set<string>>(new Set());
  const [selectedDate, setSelectedDate] = useState(new Date());

  const project = projectId ? projects.find(p => p.id === projectId) : currentProject;

  // 生成时间线事件
  const generateTimelineEvents = (): TimelineEvent[] => {
    const events: TimelineEvent[] = [];
    
    // 从录音生成事件
    recordings
      .filter(r => !project || r.projectId === project.id)
      .forEach(recording => {
        events.push({
          id: `recording-${recording.id}`,
          projectId: recording.projectId,
          type: 'meeting',
          title: `录音: ${recording.title}`,
          description: `录音时长: ${formatDuration(recording.duration)}`,
          timestamp: recording.createdAt,
          relatedIds: [recording.id],
          importance: 'medium',
          tags: recording.tags
        });
      });
    
    // 从会议纪要生成事件
    meetingMinutes
      .filter(m => !project || m.projectId === project.id)
      .forEach(minutes => {
        events.push({
          id: `minutes-${minutes.id}`,
          projectId: minutes.projectId,
          type: 'meeting',
          title: `会议纪要: ${minutes.title}`,
          description: minutes.summary,
          timestamp: minutes.createdAt,
          relatedIds: [minutes.id],
          importance: 'high',
          tags: minutes.tags
        });
      });
    
    // 从需求变更生成事件
    requirements
      .filter(r => !project || r.projectId === project.id)
      .forEach(requirement => {
        requirement.changes.forEach(change => {
          events.push({
            id: `requirement-change-${change.id}`,
            projectId: requirement.projectId,
            type: 'requirement_change',
            title: `需求${change.type === 'created' ? '创建' : '变更'}: ${requirement.title}`,
            description: change.description,
            timestamp: change.timestamp,
            relatedIds: [requirement.id, change.id],
            importance: requirement.priority === 'critical' ? 'high' : 'medium',
            tags: [requirement.priority, requirement.status]
          });
        });
      });
    
    return events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  const timelineEvents = generateTimelineEvents();

  // 筛选事件
  const filteredEvents = timelineEvents.filter(event => {
    const matchesSearch = event.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         event.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = eventTypeFilter === 'all' || event.type === eventTypeFilter;
    
    // 时间范围筛选
    const eventDate = new Date(event.timestamp);
    const now = new Date();
    const startDate = new Date();
    
    switch (timeRange) {
      case 'week':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      case 'quarter':
        startDate.setMonth(startDate.getMonth() - 3);
        break;
      case 'year':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
    }
    
    const matchesTimeRange = eventDate >= startDate;
    
    return matchesSearch && matchesType && matchesTimeRange;
  });

  // 按日期分组事件
  const groupedEvents = filteredEvents.reduce((groups, event) => {
    const date = new Date(event.timestamp).toDateString();
    if (!groups[date]) {
      groups[date] = [];
    }
    groups[date].push(event);
    return groups;
  }, {} as Record<string, TimelineEvent[]>);

  const toggleEventExpansion = (eventId: string) => {
    const newExpanded = new Set(expandedEvents);
    if (newExpanded.has(eventId)) {
      newExpanded.delete(eventId);
    } else {
      newExpanded.add(eventId);
    }
    setExpandedEvents(newExpanded);
  };

  const getEventIcon = (type: TimelineEventType) => {
    switch (type) {
      case 'meeting':
        return <Mic className="w-4 h-4" />;
      case 'requirement_change':
        return <GitBranch className="w-4 h-4" />;
      case 'milestone':
        return <Flag className="w-4 h-4" />;
      case 'decision':
        return <FileText className="w-4 h-4" />;
      default:
        return <Clock className="w-4 h-4" />;
    }
  };

  const getEventColor = (type: TimelineEventType) => {
    switch (type) {
      case 'meeting':
        return 'bg-blue-500';
      case 'requirement_change':
        return 'bg-purple-500';
      case 'milestone':
        return 'bg-green-500';
      case 'decision':
        return 'bg-orange-500';
      default:
        return 'bg-gray-500';
    }
  };

  const getEventTypeText = (type: TimelineEventType) => {
    switch (type) {
      case 'meeting':
        return '会议';
      case 'requirement_change':
        return '需求变更';
      case 'milestone':
        return '里程碑';
      case 'decision':
        return '决策';
      default:
        return '其他';
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* 页面头部 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">项目时间线</h1>
          <p className="text-gray-600 mt-1">
            {project ? `项目: ${project.name}` : '全部项目'} | 鱼骨图时间线视图
          </p>
        </div>
        <div className="flex items-center space-x-3 mt-4 sm:mt-0">
          <button className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <Download className="w-5 h-5 mr-2" />
            导出
          </button>
          <button className="inline-flex items-center px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors">
            <Share2 className="w-5 h-5 mr-2" />
            分享
          </button>
        </div>
      </div>

      {/* 控制面板 */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* 搜索和筛选 */}
          <div className="flex flex-col sm:flex-row gap-4 flex-1">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="搜索事件..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value as TimelineEventType | 'all')}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">全部类型</option>
              <option value="meeting">会议</option>
              <option value="requirement_change">需求变更</option>
              <option value="milestone">里程碑</option>
              <option value="decision">决策</option>
            </select>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as 'week' | 'month' | 'quarter' | 'year')}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="week">最近一周</option>
              <option value="month">最近一月</option>
              <option value="quarter">最近三月</option>
              <option value="year">最近一年</option>
            </select>
          </div>
        </div>
      </div>

      {/* 鱼骨图时间线 */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        {Object.keys(groupedEvents).length === 0 ? (
          <div className="text-center py-12">
            <Clock className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">暂无时间线事件</h3>
            <p className="text-gray-600">当前时间范围内没有找到相关事件</p>
          </div>
        ) : (
          <div className="relative">
            {/* 主时间轴 */}
            <div className="absolute left-1/2 transform -translate-x-1/2 w-1 bg-gradient-to-b from-blue-500 to-purple-500 h-full rounded-full"></div>
            
            {/* 事件节点 */}
            <div className="space-y-8">
              {Object.entries(groupedEvents).map(([date, events], dateIndex) => (
                <div key={date} className="relative">
                  {/* 日期标签 */}
                  <div className="flex items-center justify-center mb-6">
                    <div className="bg-white border-4 border-blue-500 rounded-full px-4 py-2 shadow-lg z-10">
                      <div className="text-sm font-bold text-blue-600">
                        {new Date(date).toLocaleDateString('zh-CN', {
                          month: 'short',
                          day: 'numeric'
                        })}
                      </div>
                      <div className="text-xs text-gray-500">
                        {new Date(date).toLocaleDateString('zh-CN', {
                          weekday: 'short'
                        })}
                      </div>
                    </div>
                  </div>
                  
                  {/* 事件分支 */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {events.map((event, eventIndex) => {
                      const isLeft = eventIndex % 2 === 0;
                      const isExpanded = expandedEvents.has(event.id);
                      
                      return (
                        <div
                          key={event.id}
                          className={`relative ${
                            isLeft ? 'lg:pr-8 lg:text-right' : 'lg:pl-8 lg:col-start-2'
                          }`}
                        >
                          {/* 连接线 */}
                          <div className={`hidden lg:block absolute top-4 w-8 h-0.5 bg-gray-300 ${
                            isLeft ? 'right-0' : 'left-0'
                          }`}></div>
                          
                          {/* 事件卡片 */}
                          <div className="bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-shadow">
                            <div className="p-4">
                              <div className="flex items-start justify-between">
                                <div className="flex items-center space-x-2">
                                  <div className={`p-2 rounded-full text-white ${getEventColor(event.type)}`}>
                                    {getEventIcon(event.type)}
                                  </div>
                                  <div>
                                    <div className="text-xs text-gray-500 mb-1">
                                      {getEventTypeText(event.type)}
                                    </div>
                                    <h4 className="font-medium text-gray-900 text-sm">
                                      {event.title}
                                    </h4>
                                  </div>
                                </div>
                                <button
                                  onClick={() => toggleEventExpansion(event.id)}
                                  className="text-gray-400 hover:text-gray-600"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                              
                              <div className="mt-2">
                                <div className="text-xs text-gray-500 mb-1">
                                  {formatRelativeTime(event.timestamp)}
                                </div>
                                <p className="text-sm text-gray-600 line-clamp-2">
                                  {event.description}
                                </p>
                              </div>
                              
                              {/* 标签 */}
                              {event.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {event.tags.slice(0, 3).map((tag, index) => (
                                    <span
                                      key={index}
                                      className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600"
                                    >
                                      <Tag className="w-3 h-3 mr-1" />
                                      {tag}
                                    </span>
                                  ))}
                                  {event.tags.length > 3 && (
                                    <span className="text-xs text-gray-400">
                                      +{event.tags.length - 3}
                                    </span>
                                  )}
                                </div>
                              )}
                              
                              {/* 展开内容 */}
                              {isExpanded && (
                                <div className="mt-4 pt-4 border-t border-gray-100">
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between text-sm">
                                      <span className="text-gray-500">重要程度:</span>
                                      <span className={`px-2 py-1 rounded-full text-xs ${
                                        event.importance === 'high' ? 'bg-red-100 text-red-600' :
                                        event.importance === 'medium' ? 'bg-yellow-100 text-yellow-600' :
                                        'bg-gray-100 text-gray-600'
                                      }`}>
                                        {event.importance === 'high' ? '高' :
                                         event.importance === 'medium' ? '中' : '低'}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between text-sm">
                                      <span className="text-gray-500">关联项目:</span>
                                      <span className="text-gray-900">
                                        {projects.find(p => p.id === event.projectId)?.name || '未知项目'}
                                      </span>
                                    </div>
                                    <div className="flex justify-end space-x-2 mt-3">
                                      <button className="inline-flex items-center px-3 py-1 text-xs bg-blue-100 text-blue-600 rounded-full hover:bg-blue-200 transition-colors">
                                        <Eye className="w-3 h-3 mr-1" />
                                        查看详情
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Timeline;