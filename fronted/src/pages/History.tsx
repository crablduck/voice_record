import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Filter,
  Calendar,
  Clock,
  Mic,
  FileText,
  Download,
  Play,
  Pause,
  Trash2,
  Edit,
  Eye,
  Tag,
  User,
  FolderOpen,
  SortAsc,
  SortDesc,
  Grid,
  List,
  Archive,
  Star,
  Share2,
  MoreHorizontal
} from 'lucide-react';
import {
  useProjectStore,
  useRecordingStore,
  useMeetingMinutesStore
} from '../store';
import { Recording, MeetingMinutes } from '../types';
import { formatRelativeTime, formatDuration, formatFileSize, truncateText } from '../lib/utils';
import { toast } from 'sonner';

type HistoryItem = {
  id: string;
  type: 'recording' | 'minutes';
  title: string;
  description: string;
  projectId: string;
  projectName: string;
  createdAt: Date;
  updatedAt: Date;
  tags: string[];
  status?: string;
  duration?: number;
  fileSize?: number;
  author?: string;
  data: Recording | MeetingMinutes;
};

type SortField = 'title' | 'createdAt' | 'updatedAt' | 'duration' | 'project';
type SortOrder = 'asc' | 'desc';
type ViewMode = 'list' | 'grid';
type FilterType = 'all' | 'recording' | 'minutes';

const History = () => {
  const { projects } = useProjectStore();
  const { recordings, deleteRecording } = useRecordingStore();
  const { meetingMinutes, deleteMeetingMinutes } = useMeetingMinutesStore();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [selectedProject, setSelectedProject] = useState<string>('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | 'week' | 'month' | 'quarter'>('all');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [currentlyPlaying, setCurrentlyPlaying] = useState<string | null>(null);

  // 合并录音和会议纪要数据
  const historyItems = useMemo(() => {
    const items: HistoryItem[] = [];
    
    // 添加录音记录
    recordings.forEach(recording => {
      const project = projects.find(p => p.id === recording.projectId);
      items.push({
        id: recording.id,
        type: 'recording',
        title: recording.title,
        description: '无描述',
        projectId: recording.projectId,
        projectName: project?.name || '未知项目',
        createdAt: recording.createdAt,
        updatedAt: recording.updatedAt,
        tags: recording.tags,
        duration: recording.duration,
        fileSize: 0,
        data: recording
      });
    });
    
    // 添加会议纪要记录
    meetingMinutes.forEach(minutes => {
      const project = projects.find(p => p.id === minutes.projectId);
      const latestVersion = minutes.versions[minutes.versions.length - 1];
      items.push({
        id: minutes.id,
        type: 'minutes',
        title: minutes.title,
        description: minutes.summary,
        projectId: minutes.projectId,
        projectName: project?.name || '未知项目',
        createdAt: minutes.createdAt,
        updatedAt: minutes.updatedAt,
        tags: minutes.tags,
        status: minutes.status,
        author: latestVersion?.createdBy,
        data: minutes
      });
    });
    
    return items;
  }, [recordings, meetingMinutes, projects]);

  // 筛选和排序
  const filteredAndSortedItems = useMemo(() => {
    let filtered = historyItems;
    
    // 搜索筛选
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(item => 
        item.title.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        item.projectName.toLowerCase().includes(query) ||
        item.tags.some(tag => tag.toLowerCase().includes(query))
      );
    }
    
    // 类型筛选
    if (filterType !== 'all') {
      filtered = filtered.filter(item => item.type === filterType);
    }
    
    // 项目筛选
    if (selectedProject !== 'all') {
      filtered = filtered.filter(item => item.projectId === selectedProject);
    }
    
    // 日期范围筛选
    if (dateRange !== 'all') {
      const now = new Date();
      const startDate = new Date();
      
      switch (dateRange) {
        case 'today':
          startDate.setHours(0, 0, 0, 0);
          break;
        case 'week':
          startDate.setDate(now.getDate() - 7);
          break;
        case 'month':
          startDate.setMonth(now.getMonth() - 1);
          break;
        case 'quarter':
          startDate.setMonth(now.getMonth() - 3);
          break;
      }
      
      filtered = filtered.filter(item => item.createdAt >= startDate);
    }
    
    // 排序
    filtered.sort((a, b) => {
      let aValue: any, bValue: any;
      
      switch (sortField) {
        case 'title':
          aValue = a.title.toLowerCase();
          bValue = b.title.toLowerCase();
          break;
        case 'createdAt':
          aValue = a.createdAt.getTime();
          bValue = b.createdAt.getTime();
          break;
        case 'updatedAt':
          aValue = a.updatedAt.getTime();
          bValue = b.updatedAt.getTime();
          break;
        case 'duration':
          aValue = a.duration || 0;
          bValue = b.duration || 0;
          break;
        case 'project':
          aValue = a.projectName.toLowerCase();
          bValue = b.projectName.toLowerCase();
          break;
        default:
          aValue = a.createdAt.getTime();
          bValue = b.createdAt.getTime();
      }
      
      if (sortOrder === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
      }
    });
    
    return filtered;
  }, [historyItems, searchQuery, filterType, selectedProject, dateRange, sortField, sortOrder]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const handleSelectItem = (id: string) => {
    setSelectedItems(prev => 
      prev.includes(id) 
        ? prev.filter(item => item !== id)
        : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedItems.length === filteredAndSortedItems.length) {
      setSelectedItems([]);
    } else {
      setSelectedItems(filteredAndSortedItems.map(item => item.id));
    }
  };

  const handleBatchDelete = () => {
    if (selectedItems.length === 0) return;
    
    if (window.confirm(`确定要删除选中的 ${selectedItems.length} 个项目吗？`)) {
      selectedItems.forEach(id => {
        const item = historyItems.find(item => item.id === id);
        if (item) {
          if (item.type === 'recording') {
            deleteRecording(id);
          } else {
            deleteMeetingMinutes(id);
          }
        }
      });
      setSelectedItems([]);
      toast.success(`已删除 ${selectedItems.length} 个项目`);
    }
  };

  const handlePlayRecording = (recordingId: string) => {
    if (currentlyPlaying === recordingId) {
      setCurrentlyPlaying(null);
      // 这里应该暂停音频播放
    } else {
      setCurrentlyPlaying(recordingId);
      // 这里应该开始音频播放
      toast.info('音频播放功能正在开发中');
    }
  };

  const handleDownload = (item: HistoryItem) => {
    if (item.type === 'recording') {
      // 下载录音文件
      toast.info('录音下载功能正在开发中');
    } else {
      // 导出会议纪要
      toast.info('会议纪要导出功能正在开发中');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'draft':
        return 'bg-yellow-100 text-yellow-800';
      case 'confirmed':
        return 'bg-blue-100 text-blue-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'draft':
        return '草稿';
      case 'confirmed':
        return '已确认';
      case 'completed':
        return '已完成';
      case 'cancelled':
        return '已取消';
      default:
        return '未知';
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* 页面头部 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">历史记录</h1>
          <p className="text-gray-600 mt-1">
            共 {filteredAndSortedItems.length} 条记录
            {selectedItems.length > 0 && (
              <span className="ml-2 text-blue-600">
                已选择 {selectedItems.length} 项
              </span>
            )}
          </p>
        </div>
        
        <div className="flex items-center space-x-3 mt-4 sm:mt-0">
          {/* 视图切换 */}
          <div className="flex bg-gray-100 rounded-lg p-1">
            <button
              onClick={() => setViewMode('list')}
              className={`p-2 rounded transition-colors ${
                viewMode === 'list' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-2 rounded transition-colors ${
                viewMode === 'grid' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>
          
          {/* 批量操作 */}
          {selectedItems.length > 0 && (
            <div className="flex items-center space-x-2">
              <button
                onClick={handleBatchDelete}
                className="inline-flex items-center px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                删除选中
              </button>
              <button
                onClick={() => toast.info('批量导出功能正在开发中')}
                className="inline-flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Download className="w-4 h-4 mr-2" />
                批量导出
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 搜索和筛选 */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          {/* 搜索框 */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              placeholder="搜索标题、描述、项目或标签..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          
          {/* 快速筛选 */}
          <div className="flex flex-wrap gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as FilterType)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">全部类型</option>
              <option value="recording">录音</option>
              <option value="minutes">会议纪要</option>
            </select>
            
            <select
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">全部项目</option>
              {projects.map(project => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="all">全部时间</option>
              <option value="today">今天</option>
              <option value="week">最近一周</option>
              <option value="month">最近一月</option>
              <option value="quarter">最近三月</option>
            </select>
            
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`p-2 rounded-lg border transition-colors ${
                showFilters ? 'bg-blue-50 border-blue-200 text-blue-600' : 'border-gray-300 text-gray-600 hover:text-gray-900'
              }`}
            >
              <Filter className="w-5 h-5" />
            </button>
          </div>
        </div>
        
        {/* 高级筛选 */}
        {showFilters && (
          <div className="mt-4 pt-4 border-t border-gray-200">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  创建时间范围
                </label>
                <div className="flex space-x-2">
                  <input
                    type="date"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <input
                    type="date"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  文件大小
                </label>
                <select className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                  <option value="all">全部大小</option>
                  <option value="small">&lt; 10MB</option>
                  <option value="medium">10MB - 100MB</option>
                  <option value="large">&gt; 100MB</option>
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  状态
                </label>
                <select className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                  <option value="all">全部状态</option>
                  <option value="draft">草稿</option>
                  <option value="confirmed">已确认</option>
                  <option value="completed">已完成</option>
                  <option value="cancelled">已取消</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 内容区域 */}
      {filteredAndSortedItems.length === 0 ? (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
          <Archive className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">暂无历史记录</h3>
          <p className="text-gray-500 mb-4">开始录音或创建会议纪要来构建历史记录</p>
          <Link
            to="/recording"
            className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Mic className="w-5 h-5 mr-2" />
            开始录音
          </Link>
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200">
          {/* 表头 */}
          {viewMode === 'list' && (
            <div className="border-b border-gray-200 p-4">
              <div className="flex items-center">
                <div className="flex items-center mr-4">
                  <input
                    type="checkbox"
                    checked={selectedItems.length === filteredAndSortedItems.length && filteredAndSortedItems.length > 0}
                    onChange={handleSelectAll}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                </div>
                <div className="flex-1 grid grid-cols-12 gap-4 text-sm font-medium text-gray-700">
                  <div className="col-span-4">
                    <button
                      onClick={() => handleSort('title')}
                      className="flex items-center space-x-1 hover:text-gray-900"
                    >
                      <span>标题</span>
                      {sortField === 'title' && (
                        sortOrder === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="col-span-2">
                    <button
                      onClick={() => handleSort('project')}
                      className="flex items-center space-x-1 hover:text-gray-900"
                    >
                      <span>项目</span>
                      {sortField === 'project' && (
                        sortOrder === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="col-span-2">
                    <button
                      onClick={() => handleSort('createdAt')}
                      className="flex items-center space-x-1 hover:text-gray-900"
                    >
                      <span>创建时间</span>
                      {sortField === 'createdAt' && (
                        sortOrder === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="col-span-2">
                    <button
                      onClick={() => handleSort('duration')}
                      className="flex items-center space-x-1 hover:text-gray-900"
                    >
                      <span>时长/状态</span>
                      {sortField === 'duration' && (
                        sortOrder === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <div className="col-span-2 text-right">
                    操作
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {/* 内容列表 */}
          <div className={viewMode === 'list' ? 'divide-y divide-gray-200' : 'p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'}>
            {filteredAndSortedItems.map((item) => (
              viewMode === 'list' ? (
                <HistoryListItem
                  key={item.id}
                  item={item}
                  isSelected={selectedItems.includes(item.id)}
                  onSelect={handleSelectItem}
                  onPlay={handlePlayRecording}
                  onDownload={handleDownload}
                  isPlaying={currentlyPlaying === item.id}
                  getStatusColor={getStatusColor}
                  getStatusText={getStatusText}
                />
              ) : (
                <HistoryGridItem
                  key={item.id}
                  item={item}
                  isSelected={selectedItems.includes(item.id)}
                  onSelect={handleSelectItem}
                  onPlay={handlePlayRecording}
                  onDownload={handleDownload}
                  isPlaying={currentlyPlaying === item.id}
                  getStatusColor={getStatusColor}
                  getStatusText={getStatusText}
                />
              )
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// 列表项组件
interface HistoryItemProps {
  item: HistoryItem;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onPlay: (id: string) => void;
  onDownload: (item: HistoryItem) => void;
  isPlaying: boolean;
  getStatusColor: (status: string) => string;
  getStatusText: (status: string) => string;
}

const HistoryListItem = ({
  item,
  isSelected,
  onSelect,
  onPlay,
  onDownload,
  isPlaying,
  getStatusColor,
  getStatusText
}: HistoryItemProps) => {
  return (
    <div className="p-4 hover:bg-gray-50 transition-colors">
      <div className="flex items-center">
        <div className="flex items-center mr-4">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onSelect(item.id)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
        </div>
        
        <div className="flex-1 grid grid-cols-12 gap-4 items-center">
          {/* 标题和描述 */}
          <div className="col-span-4">
            <div className="flex items-center space-x-3">
              <div className={`p-2 rounded-lg ${
                item.type === 'recording' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'
              }`}>
                {item.type === 'recording' ? <Mic className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <h3 className="font-medium text-gray-900 truncate">{item.title}</h3>
                <p className="text-sm text-gray-500 truncate">{truncateText(item.description, 50)}</p>
              </div>
            </div>
          </div>
          
          {/* 项目 */}
          <div className="col-span-2">
            <div className="flex items-center space-x-1 text-sm text-gray-600">
              <FolderOpen className="w-4 h-4" />
              <span className="truncate">{item.projectName}</span>
            </div>
          </div>
          
          {/* 创建时间 */}
          <div className="col-span-2">
            <div className="text-sm text-gray-600">
              <div className="flex items-center space-x-1">
                <Clock className="w-4 h-4" />
                <span>{formatRelativeTime(item.createdAt)}</span>
              </div>
              <div className="text-xs text-gray-400 mt-1">
                {item.createdAt.toLocaleDateString()}
              </div>
            </div>
          </div>
          
          {/* 时长/状态 */}
          <div className="col-span-2">
            {item.type === 'recording' ? (
              <div className="text-sm text-gray-600">
                <div>{formatDuration(item.duration || 0)}</div>
                {item.fileSize && (
                  <div className="text-xs text-gray-400">{formatFileSize(item.fileSize)}</div>
                )}
              </div>
            ) : (
              <div>
                <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                  getStatusColor(item.status || 'draft')
                }`}>
                  {getStatusText(item.status || 'draft')}
                </span>
                {item.author && (
                  <div className="text-xs text-gray-400 mt-1">
                    <User className="w-3 h-3 inline mr-1" />
                    {item.author}
                  </div>
                )}
              </div>
            )}
          </div>
          
          {/* 操作 */}
          <div className="col-span-2 flex items-center justify-end space-x-2">
            {item.type === 'recording' && (
              <button
                onClick={() => onPlay(item.id)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded"
                title={isPlaying ? '暂停' : '播放'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
            )}
            
            <Link
              to={item.type === 'recording' ? `/recording/${item.projectId}` : `/minutes/generate/${(item.data as MeetingMinutes).recordingId}`}
              className="p-1 text-blue-600 hover:text-blue-800 rounded"
              title="查看详情"
            >
              <Eye className="w-4 h-4" />
            </Link>
            
            <button
              onClick={() => onDownload(item)}
              className="p-1 text-green-600 hover:text-green-800 rounded"
              title="下载"
            >
              <Download className="w-4 h-4" />
            </button>
            
            <button
              className="p-1 text-gray-400 hover:text-gray-600 rounded"
              title="更多操作"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
      
      {/* 标签 */}
      {item.tags.length > 0 && (
        <div className="mt-2 ml-12 flex flex-wrap gap-1">
          {item.tags.slice(0, 3).map((tag, index) => (
            <span
              key={index}
              className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600"
            >
              <Tag className="w-3 h-3 mr-1" />
              {tag}
            </span>
          ))}
          {item.tags.length > 3 && (
            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600">
              +{item.tags.length - 3}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

// 网格项组件
const HistoryGridItem = ({
  item,
  isSelected,
  onSelect,
  onPlay,
  onDownload,
  isPlaying,
  getStatusColor,
  getStatusText
}: HistoryItemProps) => {
  return (
    <div className={`border border-gray-200 rounded-lg p-4 hover:border-gray-300 transition-colors ${
      isSelected ? 'ring-2 ring-blue-500 border-blue-500' : ''
    }`}>
      {/* 头部 */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center space-x-3">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onSelect(item.id)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <div className={`p-2 rounded-lg ${
            item.type === 'recording' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'
          }`}>
            {item.type === 'recording' ? <Mic className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
          </div>
        </div>
        
        <div className="flex items-center space-x-1">
          {item.type === 'recording' && (
            <button
              onClick={() => onPlay(item.id)}
              className="p-1 text-gray-400 hover:text-gray-600 rounded"
              title={isPlaying ? '暂停' : '播放'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
          )}
          
          <Link
            to={item.type === 'recording' ? `/recording/${item.projectId}` : `/minutes/generate/${(item.data as MeetingMinutes).recordingId}`}
            className="p-1 text-blue-600 hover:text-blue-800 rounded"
            title="查看详情"
          >
            <Eye className="w-4 h-4" />
          </Link>
          
          <button
            onClick={() => onDownload(item)}
            className="p-1 text-green-600 hover:text-green-800 rounded"
            title="下载"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>
      
      {/* 内容 */}
      <div className="mb-3">
        <h3 className="font-medium text-gray-900 mb-1 line-clamp-2">{item.title}</h3>
        <p className="text-sm text-gray-500 line-clamp-2">{item.description}</p>
      </div>
      
      {/* 项目和时间 */}
      <div className="flex items-center justify-between text-sm text-gray-600 mb-3">
        <div className="flex items-center space-x-1">
          <FolderOpen className="w-4 h-4" />
          <span className="truncate">{item.projectName}</span>
        </div>
        <div className="flex items-center space-x-1">
          <Clock className="w-4 h-4" />
          <span>{formatRelativeTime(item.createdAt)}</span>
        </div>
      </div>
      
      {/* 状态/时长 */}
      <div className="flex items-center justify-between mb-3">
        {item.type === 'recording' ? (
          <div className="text-sm text-gray-600">
            <div>{formatDuration(item.duration || 0)}</div>
            {item.fileSize && (
              <div className="text-xs text-gray-400">{formatFileSize(item.fileSize)}</div>
            )}
          </div>
        ) : (
          <div>
            <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
              getStatusColor(item.status || 'draft')
            }`}>
              {getStatusText(item.status || 'draft')}
            </span>
            {item.author && (
              <div className="text-xs text-gray-400 mt-1">
                <User className="w-3 h-3 inline mr-1" />
                {item.author}
              </div>
            )}
          </div>
        )}
      </div>
      
      {/* 标签 */}
      {item.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {item.tags.slice(0, 2).map((tag, index) => (
            <span
              key={index}
              className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600"
            >
              <Tag className="w-3 h-3 mr-1" />
              {tag}
            </span>
          ))}
          {item.tags.length > 2 && (
            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600">
              +{item.tags.length - 2}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default History;