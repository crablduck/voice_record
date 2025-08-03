// 项目相关类型定义
export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
  status: 'active' | 'archived' | 'completed';
  members: ProjectMember[];
  tags: string[];
}

export interface ProjectMember {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  avatar?: string;
}

// 用户相关类型定义
export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: 'admin' | 'user';
  createdAt: Date;
  updatedAt: Date;
}

// 录音相关类型定义
export interface Recording {
  id: string;
  projectId: string;
  title: string;
  duration: number; // 秒
  fileUrl: string;
  createdAt: Date;
  updatedAt: Date;
  status: 'recording' | 'completed' | 'processing' | 'failed';
  tags: string[];
  meetingType?: string;
}

// 会议纪要相关类型定义
export interface MeetingMinutes {
  id: string;
  recordingId: string;
  projectId: string;
  title: string;
  summary: string;
  content: string;
  aiGeneratedContent: string;
  editedContent: string;
  createdAt: Date;
  updatedAt: Date;
  status: 'draft' | 'reviewing' | 'approved' | 'published';
  versions: MinutesVersion[];
  requirements: Requirement[];
  comments: Comment[];
  tags: string[];
}

export interface MinutesVersion {
  id: string;
  content: string;
  summary: string;
  createdAt: Date;
  createdBy: string;
  author: string;
  changes: ContentChange[];
  comments: Comment[];
}

export interface ContentChange {
  id: string;
  type: 'addition' | 'deletion' | 'modification';
  originalText: string;
  newText: string;
  position: number;
  timestamp: number; // 对应录音时间点
  reason?: string;
}

export interface Comment {
  id: string;
  content: string;
  author: string;
  createdAt: Date;
  position: number;
  resolved: boolean;
}

// 需求追踪相关类型定义
export interface Requirement {
  id: string;
  projectId: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'draft' | 'confirmed' | 'changed' | 'completed' | 'cancelled';
  source: 'meeting' | 'manual' | 'imported';
  createdAt: Date;
  updatedAt: Date;
  dueDate?: Date;
  changes: RequirementChange[];
  relatedMeetings: string[]; // meeting minutes IDs
  tags: string[];
  assignee?: string;
}

export interface RequirementChange {
  id: string;
  requirementId: string;
  type: 'created' | 'modified' | 'status_changed' | 'deleted';
  changeType: 'created' | 'modified' | 'status_changed' | 'deleted';
  description: string;
  oldValue?: any;
  newValue: any;
  reason: string;
  impact: 'low' | 'medium' | 'high';
  author: string;
  timestamp: Date;
  createdAt: Date;
  relatedMeetingId?: string;
}

export type RequirementStatus = 'draft' | 'confirmed' | 'changed' | 'cancelled' | 'completed';
export type RequirementPriority = 'low' | 'medium' | 'high' | 'critical';

// 时间线相关类型定义
export interface TimelineEvent {
  id: string;
  projectId: string;
  type: 'meeting' | 'requirement_change' | 'milestone' | 'decision';
  title: string;
  description: string;
  timestamp: Date;
  relatedIds: string[]; // 关联的录音、纪要、需求等ID
  importance: 'low' | 'medium' | 'high';
  tags: string[];
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  description: string;
  date: Date;
  targetDate: Date;
  completedDate?: Date;
  status: 'completed' | 'pending' | 'delayed';
  priority: 'low' | 'medium' | 'high';
  progress: number;
  relatedRequirements: string[];
  tags: string[];
}

// 录音控制状态
export type RecordingState = 'idle' | 'recording' | 'paused' | 'stopped';

// 音频处理状态
export type AudioProcessingState = 'idle' | 'uploading' | 'transcribing' | 'generating' | 'completed' | 'error';

// 搜索和筛选
export interface SearchFilters {
  query: string;
  projectIds: string[];
  dateRange: {
    start: Date;
    end: Date;
  };
  tags: string[];
  status: string[];
  type: string[];
}

// 导出格式
export type ExportFormat = 'pdf' | 'word' | 'markdown' | 'html';

// 通知类型
export interface Notification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  createdAt: Date;
  read: boolean;
  actionUrl?: string;
}