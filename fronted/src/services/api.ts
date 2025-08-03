import api, { ApiResponse, PaginatedResponse } from './apiClient';
import {
  Project,
  Recording,
  MeetingMinutes,
  Requirement,
  RequirementChange,
  TimelineEvent,
  Comment,
  User
} from '../types';

// 认证相关API
export const authApi = {
  // 登录
  login: (email: string, password: string): Promise<ApiResponse<{ user: User; token: string }>> => {
    return api.post('/auth/login', { email, password });
  },
  
  // 注册
  register: (userData: { name: string; email: string; password: string }): Promise<ApiResponse<{ user: User; token: string }>> => {
    return api.post('/auth/register', userData);
  },
  
  // 获取当前用户信息
  getCurrentUser: (): Promise<ApiResponse<User>> => {
    return api.get('/auth/me');
  },
  
  // 刷新token
  refreshToken: (): Promise<ApiResponse<{ token: string }>> => {
    return api.post('/auth/refresh');
  },
  
  // 登出
  logout: (): Promise<ApiResponse<null>> => {
    return api.post('/auth/logout');
  }
};

// 项目相关API
export const projectApi = {
  // 获取项目列表
  getProjects: (params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    includeArchived?: boolean;
  }): Promise<PaginatedResponse<Project>> => {
    return api.paginated('/projects', params);
  },
  
  // 获取项目详情
  getProject: (id: string): Promise<ApiResponse<Project>> => {
    return api.get(`/projects/${id}`);
  },
  
  // 创建项目
  createProject: (projectData: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApiResponse<Project>> => {
    return api.post('/projects', projectData);
  },
  
  // 更新项目
  updateProject: (id: string, updates: Partial<Project>): Promise<ApiResponse<Project>> => {
    return api.put(`/projects/${id}`, updates);
  },
  
  // 删除项目
  deleteProject: (id: string): Promise<ApiResponse<null>> => {
    return api.delete(`/projects/${id}`);
  },
  
  // 添加项目成员
  addMember: (projectId: string, memberData: { email: string; role: string }): Promise<ApiResponse<any>> => {
    return api.post(`/projects/${projectId}/members`, memberData);
  },
  
  // 移除项目成员
  removeMember: (projectId: string, userId: string): Promise<ApiResponse<null>> => {
    return api.delete(`/projects/${projectId}/members/${userId}`);
  }
};

// 录音相关API
export const recordingApi = {
  // 获取录音列表
  getRecordings: (params?: {
    projectId?: string;
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }): Promise<PaginatedResponse<Recording>> => {
    return api.paginated('/recordings', params);
  },
  
  // 获取录音详情
  getRecording: (id: string): Promise<ApiResponse<Recording>> => {
    return api.get(`/recordings/${id}`);
  },
  
  // 创建录音记录
  createRecording: (recordingData: Omit<Recording, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApiResponse<Recording>> => {
    return api.post('/recordings', recordingData);
  },
  
  // 更新录音
  updateRecording: (id: string, updates: Partial<Recording>): Promise<ApiResponse<Recording>> => {
    return api.put(`/recordings/${id}`, updates);
  },
  
  // 删除录音
  deleteRecording: (id: string): Promise<ApiResponse<null>> => {
    return api.delete(`/recordings/${id}`);
  },
  
  // 上传录音文件
  uploadRecording: (file: File, metadata: any): Promise<ApiResponse<Recording>> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('metadata', JSON.stringify(metadata));
    return api.upload('/recordings/upload', formData);
  }
};

// 会议纪要相关API
export const minutesApi = {
  // 获取会议纪要列表
  getMinutes: (params?: {
    projectId?: string;
    recordingId?: string;
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<PaginatedResponse<MeetingMinutes>> => {
    return api.paginated('/minutes', params);
  },
  
  // 获取会议纪要详情
  getMinutesById: (id: string): Promise<ApiResponse<MeetingMinutes>> => {
    return api.get(`/minutes/${id}`);
  },
  
  // 创建会议纪要
  createMinutes: (minutesData: Omit<MeetingMinutes, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApiResponse<MeetingMinutes>> => {
    return api.post('/minutes', minutesData);
  },
  
  // 更新会议纪要
  updateMinutes: (id: string, updates: Partial<MeetingMinutes>): Promise<ApiResponse<MeetingMinutes>> => {
    return api.put(`/minutes/${id}`, updates);
  },
  
  // 删除会议纪要
  deleteMinutes: (id: string): Promise<ApiResponse<null>> => {
    return api.delete(`/minutes/${id}`);
  },
  
  // 生成AI纪要
  generateAIMinutes: (recordingId: string, options?: any): Promise<ApiResponse<MeetingMinutes>> => {
    return api.post('/minutes/generate', { recordingId, ...options });
  },
  
  // 添加评论
  addComment: (minutesId: string, comment: Omit<Comment, 'id' | 'createdAt'>): Promise<ApiResponse<Comment>> => {
    return api.post(`/minutes/${minutesId}/comments`, comment);
  },
  
  // 删除评论
  deleteComment: (minutesId: string, commentId: string): Promise<ApiResponse<null>> => {
    return api.delete(`/minutes/${minutesId}/comments/${commentId}`);
  }
};

// 需求管理相关API
export const requirementApi = {
  // 获取需求列表
  getRequirements: (params?: {
    projectId?: string;
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
  }): Promise<PaginatedResponse<Requirement>> => {
    return api.paginated('/requirements', params);
  },
  
  // 获取需求详情
  getRequirement: (id: string): Promise<ApiResponse<Requirement>> => {
    return api.get(`/requirements/${id}`);
  },
  
  // 创建需求
  createRequirement: (requirementData: Omit<Requirement, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApiResponse<Requirement>> => {
    return api.post('/requirements', requirementData);
  },
  
  // 更新需求
  updateRequirement: (id: string, updates: Partial<Requirement>): Promise<ApiResponse<Requirement>> => {
    return api.put(`/requirements/${id}`, updates);
  },
  
  // 删除需求
  deleteRequirement: (id: string): Promise<ApiResponse<null>> => {
    return api.delete(`/requirements/${id}`);
  },
  
  // 获取需求变更历史
  getRequirementChanges: (requirementId: string): Promise<ApiResponse<RequirementChange[]>> => {
    return api.get(`/requirements/${requirementId}/changes`);
  }
};

// 时间线相关API
export const timelineApi = {
  // 获取时间线事件
  getTimelineEvents: (params?: {
    projectId?: string;
    page?: number;
    limit?: number;
    eventType?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<PaginatedResponse<TimelineEvent>> => {
    return api.paginated('/timeline', params);
  },
  
  // 创建时间线事件
  createTimelineEvent: (eventData: Omit<TimelineEvent, 'id' | 'createdAt'>): Promise<ApiResponse<TimelineEvent>> => {
    return api.post('/timeline', eventData);
  },
  
  // 更新时间线事件
  updateTimelineEvent: (id: string, updates: Partial<TimelineEvent>): Promise<ApiResponse<TimelineEvent>> => {
    return api.put(`/timeline/${id}`, updates);
  },
  
  // 删除时间线事件
  deleteTimelineEvent: (id: string): Promise<ApiResponse<null>> => {
    return api.delete(`/timeline/${id}`);
  }
};

// AI服务相关API
export const aiApi = {
  // 检查AI服务状态
  checkServiceStatus: (): Promise<ApiResponse<{ whisperAvailable: boolean; ollamaAvailable: boolean }>> => {
    return api.get('/ai/status');
  },
  
  // 语音转文字
  transcribeAudio: (file: File, options?: { language?: string; prompt?: string }): Promise<ApiResponse<{ text: string; segments?: any[] }>> => {
    const formData = new FormData();
    formData.append('file', file);
    if (options?.language) formData.append('language', options.language);
    if (options?.prompt) formData.append('prompt', options.prompt);
    return api.upload('/ai/transcribe', formData);
  },
  
  // 生成会议纪要
  generateMinutes: (data: {
    transcription: string;
    meetingType: string;
    participants: string[];
    meetingTitle: string;
    customPrompt?: string;
  }): Promise<ApiResponse<{ content: string; summary: string; actionItems: string[]; keyDecisions: string[] }>> => {
    return api.post('/ai/generate-minutes', data);
  }
};

// 文件上传相关API
export const uploadApi = {
  // 上传文件
  uploadFile: (file: File, type: string): Promise<ApiResponse<{ url: string; filename: string }>> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);
    return api.upload('/upload', formData);
  },
  
  // 删除文件
  deleteFile: (filename: string): Promise<ApiResponse<null>> => {
    return api.delete(`/upload/${filename}`);
  }
};

// 导出所有API
export default {
  auth: authApi,
  project: projectApi,
  recording: recordingApi,
  minutes: minutesApi,
  requirement: requirementApi,
  timeline: timelineApi,
  ai: aiApi,
  upload: uploadApi
};