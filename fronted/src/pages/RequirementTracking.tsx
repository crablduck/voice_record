import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Plus,
  Search,
  Filter,
  Edit,
  Trash2,
  Eye,
  GitBranch,
  Clock,
  User,
  MessageSquare,
  CheckCircle,
  AlertCircle,
  ArrowRight,
  FileText,
  Tag,
  Calendar,
  TrendingUp,
  BarChart3,
  GitCompare,
  History,
  Download,
  Upload
} from 'lucide-react';
import { useRequirementStore, useProjectStore, useMeetingMinutesStore } from '../store';
import { Requirement, RequirementChange, RequirementStatus, RequirementPriority } from '../types';
import { formatRelativeTime, generateId } from '../lib/utils';
import { toast } from 'sonner';

const RequirementTracking = () => {
  const { projectId } = useParams<{ projectId?: string }>();
  const { projects } = useProjectStore();
  const { meetingMinutes } = useMeetingMinutesStore();
  const {
    requirements,
    addRequirement,
    updateRequirement,
    deleteRequirement,
    addChange
  } = useRequirementStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RequirementStatus | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<RequirementPriority | 'all'>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showChangeModal, setShowChangeModal] = useState(false);
  const [selectedRequirement, setSelectedRequirement] = useState<Requirement | null>(null);
  const [showVersionCompare, setShowVersionCompare] = useState(false);
  const [compareVersions, setCompareVersions] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [viewMode, setViewMode] = useState<'list' | 'timeline' | 'analytics'>('list');

  // 筛选需求
  const filteredRequirements = requirements.filter(req => {
    if (projectId && req.projectId !== projectId) return false;
    
    const matchesSearch = req.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         req.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || req.status === statusFilter;
    const matchesPriority = priorityFilter === 'all' || req.priority === priorityFilter;
    
    return matchesSearch && matchesStatus && matchesPriority;
  });

  const project = projectId ? projects.find(p => p.id === projectId) : null;

  const handleCreateRequirement = (data: Omit<Requirement, 'id' | 'createdAt' | 'updatedAt' | 'changes'>) => {
    const requirementId = generateId();
    const requirement: Requirement = {
      ...data,
      id: requirementId,
      createdAt: new Date(),
      updatedAt: new Date(),
      changes: [{
        id: generateId(),
        requirementId: requirementId,
        type: 'created',
        changeType: 'created',
        description: '创建需求',
        oldValue: '',
        newValue: JSON.stringify(data),
        reason: '初始创建',
        impact: 'medium',
        author: '当前用户',
        timestamp: new Date(),
        createdAt: new Date()
      }]
    };
    
    addRequirement(requirement);
    setShowCreateModal(false);
    toast.success('需求创建成功');
  };

  const handleUpdateRequirement = (id: string, updates: Partial<Requirement>) => {
    const requirement = requirements.find(r => r.id === id);
    if (!requirement) return;
    
    const changes: RequirementChange[] = [];
    
    // 检测变更
    Object.entries(updates).forEach(([key, newValue]) => {
      const oldValue = requirement[key as keyof Requirement];
      if (oldValue !== newValue && key !== 'updatedAt') {
        changes.push({
          id: generateId(),
          requirementId: requirement.id,
          type: 'modified',
          changeType: 'modified',
          description: `更新${getFieldName(key)}`,
          oldValue: String(oldValue || ''),
          newValue: String(newValue || ''),
          reason: '手动更新',
          impact: 'medium',
          author: '当前用户',
          timestamp: new Date(),
          createdAt: new Date()
        });
      }
    });
    
    updateRequirement(id, { ...updates, updatedAt: new Date() });
    
    // 添加变更记录
    changes.forEach(change => addChange(id, change));
    
    toast.success('需求更新成功');
  };

  const handleDeleteRequirement = (id: string) => {
    if (window.confirm('确定要删除这个需求吗？此操作不可撤销。')) {
      deleteRequirement(id);
      toast.success('需求删除成功');
    }
  };

  const getFieldName = (field: string): string => {
    const fieldNames: Record<string, string> = {
      title: '标题',
      description: '描述',
      status: '状态',
      priority: '优先级',
      assignee: '负责人',
      dueDate: '截止日期',
      tags: '标签'
    };
    return fieldNames[field] || field;
  };

  const getStatusColor = (status: RequirementStatus) => {
    switch (status) {
      case 'draft':
        return 'bg-gray-100 text-gray-800';
      case 'confirmed':
        return 'bg-yellow-100 text-yellow-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      case 'changed':
        return 'bg-blue-100 text-blue-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getPriorityColor = (priority: RequirementPriority) => {
    switch (priority) {
      case 'low':
        return 'text-green-600';
      case 'medium':
        return 'text-yellow-600';
      case 'high':
        return 'text-orange-600';
      case 'critical':
        return 'text-red-600';
      default:
        return 'text-gray-600';
    }
  };

  const getStatusText = (status: RequirementStatus) => {
    switch (status) {
      case 'draft':
        return '草稿';
      case 'confirmed':
        return '已确认';
      case 'changed':
        return '已变更';
      case 'cancelled':
        return '已取消';
      case 'completed':
        return '已完成';
      default:
        return '未知';
    }
  };

  const getPriorityText = (priority: RequirementPriority) => {
    switch (priority) {
      case 'low':
        return '低';
      case 'medium':
        return '中';
      case 'high':
        return '高';
      case 'critical':
        return '紧急';
      default:
        return '未知';
    }
  };

  // 统计数据
  const stats = {
    total: filteredRequirements.length,
    draft: filteredRequirements.filter(r => r.status === 'draft').length,
    review: filteredRequirements.filter(r => r.status === 'confirmed').length,
     approved: filteredRequirements.filter(r => r.status === 'completed').length,
     implemented: filteredRequirements.filter(r => r.status === 'completed').length,
     rejected: filteredRequirements.filter(r => r.status === 'cancelled').length
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* 页面头部 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">需求跟踪</h1>
          <p className="text-gray-600 mt-1">
            {project ? `项目: ${project.name}` : '全部项目'} | 管理和跟踪需求变更
          </p>
        </div>
        <div className="flex items-center space-x-3 mt-4 sm:mt-0">
          <div className="flex bg-gray-100 rounded-lg p-1">
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                viewMode === 'list' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              列表
            </button>
            <button
              onClick={() => setViewMode('timeline')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                viewMode === 'timeline' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              时间线
            </button>
            <button
              onClick={() => setViewMode('analytics')}
              className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                viewMode === 'analytics' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              分析
            </button>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Plus className="w-5 h-5 mr-2" />
            新建需求
          </button>
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="text-2xl font-bold text-gray-900">{stats.total}</div>
          <div className="text-sm text-gray-600">总计</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="text-2xl font-bold text-gray-600">{stats.draft}</div>
          <div className="text-sm text-gray-600">草稿</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="text-2xl font-bold text-yellow-600">{stats.review}</div>
          <div className="text-sm text-gray-600">审核中</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="text-2xl font-bold text-green-600">{stats.approved}</div>
          <div className="text-sm text-gray-600">已批准</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="text-2xl font-bold text-blue-600">{stats.implemented}</div>
          <div className="text-sm text-gray-600">已实现</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="text-2xl font-bold text-red-600">{stats.rejected}</div>
          <div className="text-sm text-gray-600">已拒绝</div>
        </div>
      </div>

      {/* 搜索和筛选 */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              placeholder="搜索需求标题或描述..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as RequirementStatus | 'all')}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="all">全部状态</option>
            <option value="draft">草稿</option>
            <option value="confirmed">已确认</option>
            <option value="changed">已变更</option>
            <option value="cancelled">已取消</option>
            <option value="completed">已完成</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as RequirementPriority | 'all')}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="all">全部优先级</option>
            <option value="low">低</option>
            <option value="medium">中</option>
            <option value="high">高</option>
            <option value="critical">紧急</option>
          </select>
        </div>
      </div>

      {/* 内容区域 */}
      {viewMode === 'list' && (
        <RequirementList
          requirements={filteredRequirements}
          onEdit={setSelectedRequirement}
          onDelete={handleDeleteRequirement}
          onUpdate={handleUpdateRequirement}
          onShowChanges={(req) => {
            setSelectedRequirement(req);
            setShowChangeModal(true);
          }}
        />
      )}

      {viewMode === 'timeline' && (
        <RequirementTimeline requirements={filteredRequirements} />
      )}

      {viewMode === 'analytics' && (
        <RequirementAnalytics requirements={filteredRequirements} />
      )}

      {/* 创建需求模态框 */}
      {showCreateModal && (
        <CreateRequirementModal
          projectId={projectId}
          onClose={() => setShowCreateModal(false)}
          onSubmit={handleCreateRequirement}
        />
      )}

      {/* 需求变更历史模态框 */}
      {showChangeModal && selectedRequirement && (
        <RequirementChangesModal
          requirement={selectedRequirement}
          onClose={() => {
            setShowChangeModal(false);
            setSelectedRequirement(null);
          }}
        />
      )}
    </div>
  );
};

// 需求列表组件
interface RequirementListProps {
  requirements: Requirement[];
  onEdit: (requirement: Requirement) => void;
  onDelete: (id: string) => void;
  onUpdate: (id: string, updates: Partial<Requirement>) => void;
  onShowChanges: (requirement: Requirement) => void;
}

const RequirementList = ({ requirements, onEdit, onDelete, onUpdate, onShowChanges }: RequirementListProps) => {
  const getStatusColor = (status: RequirementStatus) => {
    switch (status) {
      case 'draft':
        return 'bg-gray-100 text-gray-800';
      case 'confirmed':
        return 'bg-yellow-100 text-yellow-800';
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'cancelled':
        return 'bg-red-100 text-red-800';
      case 'changed':
        return 'bg-blue-100 text-blue-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getPriorityColor = (priority: RequirementPriority) => {
    switch (priority) {
      case 'low':
        return 'text-green-600';
      case 'medium':
        return 'text-yellow-600';
      case 'high':
        return 'text-orange-600';
      case 'critical':
        return 'text-red-600';
      default:
        return 'text-gray-600';
    }
  };

  const getStatusText = (status: RequirementStatus) => {
    switch (status) {
      case 'draft':
        return '草稿';
      case 'confirmed':
        return '已确认';
      case 'completed':
        return '已完成';
      case 'cancelled':
        return '已取消';
      case 'changed':
        return '已变更';
      default:
        return '未知';
    }
  };

  const getPriorityText = (priority: RequirementPriority) => {
    switch (priority) {
      case 'low':
        return '低';
      case 'medium':
        return '中';
      case 'high':
        return '高';
      case 'critical':
        return '紧急';
      default:
        return '未知';
    }
  };

  if (requirements.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
        <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-2">暂无需求</h3>
        <p className="text-gray-500">创建您的第一个需求来开始跟踪</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                需求
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                状态
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                优先级
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                负责人
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                更新时间
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                操作
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {requirements.map((requirement) => (
              <tr key={requirement.id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <div>
                    <div className="font-medium text-gray-900">{requirement.title}</div>
                    <div className="text-sm text-gray-500 line-clamp-2">{requirement.description}</div>
                    {requirement.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {requirement.tags.slice(0, 3).map((tag, index) => (
                          <span
                            key={index}
                            className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600"
                          >
                            <Tag className="w-3 h-3 mr-1" />
                            {tag}
                          </span>
                        ))}
                        {requirement.tags.length > 3 && (
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-600">
                            +{requirement.tags.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(requirement.status)}`}>
                    {getStatusText(requirement.status)}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <span className={`font-medium ${getPriorityColor(requirement.priority)}`}>
                    {getPriorityText(requirement.priority)}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center space-x-2">
                    <User className="w-4 h-4 text-gray-400" />
                    <span className="text-sm text-gray-900">{requirement.assignee || '未分配'}</span>
                  </div>
                </td>
                <td className="px-6 py-4 text-sm text-gray-500">
                  {formatRelativeTime(requirement.updatedAt)}
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => onEdit(requirement)}
                      className="p-1 text-gray-400 hover:text-gray-600 rounded"
                      title="编辑"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onShowChanges(requirement)}
                      className="p-1 text-blue-600 hover:text-blue-800 rounded"
                      title="查看变更历史"
                    >
                      <History className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDelete(requirement.id)}
                      className="p-1 text-red-600 hover:text-red-800 rounded"
                      title="删除"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// 需求时间线组件
interface RequirementTimelineProps {
  requirements: Requirement[];
}

const RequirementTimeline = ({ requirements }: RequirementTimelineProps) => {
  // 收集所有变更记录并按时间排序
  const allChanges = requirements
    .flatMap(req => 
      req.changes.map(change => ({
        ...change,
        requirement: req
      }))
    )
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-6">需求变更时间线</h2>
      
      {allChanges.length > 0 ? (
        <div className="space-y-6">
          {allChanges.map((change) => (
            <div key={change.id} className="flex space-x-4">
              <div className="flex-shrink-0">
                <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                  <GitBranch className="w-4 h-4 text-blue-600" />
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center space-x-2 mb-1">
                  <span className="font-medium text-gray-900">{change.requirement.title}</span>
                  <span className="text-sm text-gray-500">•</span>
                  <span className="text-sm text-gray-500">{change.description}</span>
                </div>
                <div className="text-sm text-gray-600 mb-2">
                  {change.oldValue && change.newValue && (
                    <div className="flex items-center space-x-2">
                      <span className="bg-red-100 text-red-800 px-2 py-1 rounded text-xs">
                        {change.oldValue}
                      </span>
                      <ArrowRight className="w-3 h-3 text-gray-400" />
                      <span className="bg-green-100 text-green-800 px-2 py-1 rounded text-xs">
                        {change.newValue}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center space-x-4 text-xs text-gray-500">
                  <div className="flex items-center space-x-1">
                    <User className="w-3 h-3" />
                    <span>{change.author}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <Clock className="w-3 h-3" />
                    <span>{formatRelativeTime(change.timestamp)}</span>
                  </div>
                  {change.reason && (
                    <div className="flex items-center space-x-1">
                      <MessageSquare className="w-3 h-3" />
                      <span>{change.reason}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-8">
          <Clock className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">暂无变更记录</p>
        </div>
      )}
    </div>
  );
};

// 需求分析组件
interface RequirementAnalyticsProps {
  requirements: Requirement[];
}

const RequirementAnalytics = ({ requirements }: RequirementAnalyticsProps) => {
  // 状态分布
  const statusDistribution = {
    draft: requirements.filter(r => r.status === 'draft').length,
    review: requirements.filter(r => r.status === 'confirmed').length,
     approved: requirements.filter(r => r.status === 'completed').length,
     rejected: requirements.filter(r => r.status === 'cancelled').length,
     implemented: requirements.filter(r => r.status === 'completed').length
  };

  // 优先级分布
  const priorityDistribution = {
    low: requirements.filter(r => r.priority === 'low').length,
    medium: requirements.filter(r => r.priority === 'medium').length,
    high: requirements.filter(r => r.priority === 'high').length,
    critical: requirements.filter(r => r.priority === 'critical').length
  };

  // 变更趋势（最近30天）
  const last30Days = new Date();
  last30Days.setDate(last30Days.getDate() - 30);
  
  const recentChanges = requirements
    .flatMap(req => req.changes)
    .filter(change => new Date(change.timestamp) >= last30Days)
    .length;

  return (
    <div className="space-y-6">
      {/* 概览指标 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <FileText className="w-8 h-8 text-blue-600" />
            </div>
            <div className="ml-4">
              <div className="text-2xl font-bold text-gray-900">{requirements.length}</div>
              <div className="text-sm text-gray-600">总需求数</div>
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <TrendingUp className="w-8 h-8 text-green-600" />
            </div>
            <div className="ml-4">
              <div className="text-2xl font-bold text-gray-900">{statusDistribution.implemented}</div>
              <div className="text-sm text-gray-600">已实现</div>
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <Clock className="w-8 h-8 text-yellow-600" />
            </div>
            <div className="ml-4">
              <div className="text-2xl font-bold text-gray-900">{statusDistribution.review}</div>
              <div className="text-sm text-gray-600">审核中</div>
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <GitBranch className="w-8 h-8 text-purple-600" />
            </div>
            <div className="ml-4">
              <div className="text-2xl font-bold text-gray-900">{recentChanges}</div>
              <div className="text-sm text-gray-600">近30天变更</div>
            </div>
          </div>
        </div>
      </div>

      {/* 图表区域 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 状态分布 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">状态分布</h3>
          <div className="space-y-3">
            {Object.entries(statusDistribution).map(([status, count]) => {
              const percentage = requirements.length > 0 ? (count / requirements.length) * 100 : 0;
              return (
                <div key={status} className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className={`w-3 h-3 rounded-full ${
                      status === 'draft' ? 'bg-gray-400' :
                      status === 'review' ? 'bg-yellow-400' :
                      status === 'approved' ? 'bg-green-400' :
                      status === 'rejected' ? 'bg-red-400' :
                      'bg-blue-400'
                    }`} />
                    <span className="text-sm text-gray-700 capitalize">
                      {status === 'draft' ? '草稿' :
                       status === 'review' ? '审核中' :
                       status === 'approved' ? '已批准' :
                       status === 'rejected' ? '已拒绝' :
                       '已实现'}
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <div className="w-20 bg-gray-200 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full ${
                          status === 'draft' ? 'bg-gray-400' :
                          status === 'review' ? 'bg-yellow-400' :
                          status === 'approved' ? 'bg-green-400' :
                          status === 'rejected' ? 'bg-red-400' :
                          'bg-blue-400'
                        }`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <span className="text-sm font-medium text-gray-900 w-8">{count}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 优先级分布 */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">优先级分布</h3>
          <div className="space-y-3">
            {Object.entries(priorityDistribution).map(([priority, count]) => {
              const percentage = requirements.length > 0 ? (count / requirements.length) * 100 : 0;
              return (
                <div key={priority} className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className={`w-3 h-3 rounded-full ${
                      priority === 'low' ? 'bg-green-400' :
                      priority === 'medium' ? 'bg-yellow-400' :
                      priority === 'high' ? 'bg-orange-400' :
                      'bg-red-400'
                    }`} />
                    <span className="text-sm text-gray-700 capitalize">
                      {priority === 'low' ? '低' :
                       priority === 'medium' ? '中' :
                       priority === 'high' ? '高' :
                       '紧急'}
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <div className="w-20 bg-gray-200 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full ${
                          priority === 'low' ? 'bg-green-400' :
                          priority === 'medium' ? 'bg-yellow-400' :
                          priority === 'high' ? 'bg-orange-400' :
                          'bg-red-400'
                        }`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <span className="text-sm font-medium text-gray-900 w-8">{count}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

// 创建需求模态框
interface CreateRequirementModalProps {
  projectId?: string;
  onClose: () => void;
  onSubmit: (data: Omit<Requirement, 'id' | 'createdAt' | 'updatedAt' | 'changes'>) => void;
}

const CreateRequirementModal = ({ projectId, onClose, onSubmit }: CreateRequirementModalProps) => {
  const { projects } = useProjectStore();
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    projectId: projectId || '',
    status: 'draft' as RequirementStatus,
    priority: 'medium' as RequirementPriority,
    assignee: '',
    dueDate: '',
    tags: [] as string[],
    source: 'manual' as const
  });
  const [tagInput, setTagInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.projectId) {
      toast.error('请填写必填字段');
      return;
    }
    
    const submitData = {
      ...formData,
      dueDate: formData.dueDate ? new Date(formData.dueDate) : undefined
    };
    
    onSubmit({
      ...submitData,
      relatedMeetings: []
    });
  };

  const handleAddTag = () => {
    if (tagInput.trim() && !formData.tags.includes(tagInput.trim())) {
      setFormData({
        ...formData,
        tags: [...formData.tags, tagInput.trim()]
      });
      setTagInput('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setFormData({
      ...formData,
      tags: formData.tags.filter(t => t !== tag)
    });
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">创建新需求</h2>
          
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  需求标题 *
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="输入需求标题"
                  required
                />
              </div>
              
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  需求描述
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="详细描述需求内容"
                  rows={4}
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  所属项目 *
                </label>
                <select
                  value={formData.projectId}
                  onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  required
                >
                  <option value="">选择项目</option>
                  {projects.map(project => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  优先级
                </label>
                <select
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: e.target.value as RequirementPriority })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="low">低</option>
                  <option value="medium">中</option>
                  <option value="high">高</option>
                  <option value="critical">紧急</option>
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  负责人
                </label>
                <input
                  type="text"
                  value={formData.assignee}
                  onChange={(e) => setFormData({ ...formData, assignee: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="指定负责人"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  截止日期
                </label>
                <input
                  type="date"
                  value={formData.dueDate}
                  onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>
            
            {/* 标签 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                标签
              </label>
              <div className="flex space-x-2 mb-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="输入标签"
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
                >
                  添加
                </button>
              </div>
              {formData.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {formData.tags.map((tag, index) => (
                    <span
                      key={index}
                      className="inline-flex items-center px-2 py-1 bg-blue-100 text-blue-800 text-sm rounded-full"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="ml-1 text-blue-600 hover:text-blue-800"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            
            <div className="flex justify-end space-x-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                创建需求
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// 需求变更历史模态框
interface RequirementChangesModalProps {
  requirement: Requirement;
  onClose: () => void;
}

const RequirementChangesModal = ({ requirement, onClose }: RequirementChangesModalProps) => {
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-gray-900">
              需求变更历史 - {requirement.title}
            </h2>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
            >
              ×
            </button>
          </div>
          
          <div className="space-y-4">
            {requirement.changes.map((change) => (
              <div key={change.id} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-medium text-gray-900">{change.description}</h3>
                    <div className="flex items-center space-x-4 text-sm text-gray-500 mt-1">
                      <div className="flex items-center space-x-1">
                        <User className="w-4 h-4" />
                        <span>{change.author}</span>
                      </div>
                      <div className="flex items-center space-x-1">
                        <Clock className="w-4 h-4" />
                        <span>{formatRelativeTime(change.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                    change.type === 'created' ? 'bg-green-100 text-green-800' :
                    change.type === 'modified' ? 'bg-blue-100 text-blue-800' :
                    'bg-gray-100 text-gray-800'
                  }`}>
                    {change.type === 'created' ? '创建' :
                     change.type === 'modified' ? '更新' :
                     change.type}
                  </span>
                </div>
                
                {change.oldValue && change.newValue && (
                  <div className="bg-gray-50 rounded-lg p-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="text-xs font-medium text-gray-500 mb-1">变更前</div>
                        <div className="text-sm text-gray-900 bg-red-50 border border-red-200 rounded p-2">
                          {change.oldValue}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-medium text-gray-500 mb-1">变更后</div>
                        <div className="text-sm text-gray-900 bg-green-50 border border-green-200 rounded p-2">
                          {change.newValue}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                
                {change.reason && (
                  <div className="mt-3">
                    <div className="text-xs font-medium text-gray-500 mb-1">变更原因</div>
                    <div className="text-sm text-gray-700">{change.reason}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RequirementTracking;