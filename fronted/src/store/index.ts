import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import {
  Project,
  Recording,
  MeetingMinutes,
  Requirement,
  RequirementChange,
  TimelineEvent,
  Milestone,
  Notification,
  RecordingState,
  AudioProcessingState,
  Comment
} from '../types';
import { projectApi, recordingApi, minutesApi, requirementApi, timelineApi } from '../services/api';

const generateId = () => {
  return Math.random().toString(36).substr(2, 9);
};

// 项目状态管理
interface ProjectStore {
  projects: Project[];
  currentProject: Project | null;
  loading: boolean;
  error: string | null;
  fetchProjects: () => Promise<void>;
  addProject: (project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  setCurrentProject: (project: Project | null) => void;
}

export const useProjectStore = create<ProjectStore>()
  (devtools(
    persist(
      (set, get) => ({
        projects: [],
        currentProject: null,
        loading: false,
        error: null,
        
        fetchProjects: async () => {
          set({ loading: true, error: null });
          try {
            const response = await projectApi.getProjects();
            // 后端直接返回数组，不是包装在data字段中
            const data = Array.isArray(response) ? response : response.data || [];
            set({ projects: data, loading: false });
          } catch (error) {
            console.error('获取项目失败:', error);
            set({ error: '获取项目失败', loading: false });
          }
        },
        
        addProject: async (projectData) => {
          set({ loading: true, error: null });
          try {
            const response = await projectApi.createProject(projectData);
            set((state) => ({
              projects: [...state.projects, response.data],
              loading: false
            }));
          } catch (error) {
            console.error('创建项目失败:', error);
            set({ error: '创建项目失败', loading: false });
            throw error;
          }
        },
        
        updateProject: async (id, updates) => {
          set({ loading: true, error: null });
          try {
            const response = await projectApi.updateProject(id, updates);
            set((state) => ({
              projects: state.projects.map(project =>
                project.id === id ? response.data : project
              ),
              currentProject: state.currentProject?.id === id ? response.data : state.currentProject,
              loading: false
            }));
          } catch (error) {
            console.error('更新项目失败:', error);
            set({ error: '更新项目失败', loading: false });
            throw error;
          }
        },
        
        deleteProject: async (id) => {
          set({ loading: true, error: null });
          try {
            await projectApi.deleteProject(id);
            set((state) => ({
              projects: state.projects.filter(project => project.id !== id),
              currentProject: state.currentProject?.id === id ? null : state.currentProject,
              loading: false
            }));
          } catch (error) {
            console.error('删除项目失败:', error);
            set({ error: '删除项目失败', loading: false });
            throw error;
          }
        },
        
        setCurrentProject: (project) => {
          set({ currentProject: project });
        }
      }),
      {
        name: 'ProjectStore',
        partialize: (state: ProjectStore) => ({ projects: state.projects, currentProject: state.currentProject })
      }
    ),
    { name: 'ProjectStore' }
  ));

// 录音状态管理
interface RecordingStore {
  recordings: Recording[];
  currentRecording: Recording | null;
  recordingState: RecordingState;
  audioProcessingState: AudioProcessingState;
  loading: boolean;
  error: string | null;
  fetchRecordings: (projectId?: string) => Promise<void>;
  addRecording: (recording: Omit<Recording, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateRecording: (id: string, updates: Partial<Recording>) => Promise<void>;
  deleteRecording: (id: string) => Promise<void>;
  uploadRecording: (file: File, metadata: any) => Promise<Recording>;
  setCurrentRecording: (recording: Recording | null) => void;
  setRecordingState: (state: RecordingState) => void;
  setAudioProcessingState: (state: AudioProcessingState) => void;
  getRecordingsByProject: (projectId: string) => Recording[];
  startRecording: () => void;
  stopRecording: () => void;
  pauseRecording: () => void;
  resumeRecording: () => void;
  saveRecording: (recording: Recording) => void;
}

export const useRecordingStore = create<RecordingStore>()
  (devtools(
    persist(
      (set, get) => ({
        recordings: [],
        currentRecording: null,
        recordingState: 'idle',
        audioProcessingState: 'idle',
        loading: false,
        error: null,
        
        fetchRecordings: async (projectId) => {
          set({ loading: true, error: null });
          try {
            const response = await recordingApi.getRecordings({ projectId });
            set({ recordings: response.data, loading: false });
          } catch (error) {
            console.error('获取录音列表失败:', error);
            set({ error: '获取录音列表失败', loading: false });
          }
        },
        
        addRecording: async (recordingData) => {
          set({ loading: true, error: null });
          try {
            const response = await recordingApi.createRecording(recordingData);
            set((state) => ({
              recordings: [...state.recordings, response.data],
              loading: false
            }));
          } catch (error) {
            console.error('创建录音记录失败:', error);
            set({ error: '创建录音记录失败', loading: false });
            throw error;
          }
        },
        
        updateRecording: async (id, updates) => {
          set({ loading: true, error: null });
          try {
            const response = await recordingApi.updateRecording(id, updates);
            set((state) => ({
              recordings: state.recordings.map(recording =>
                recording.id === id ? response.data : recording
              ),
              currentRecording: state.currentRecording?.id === id ? response.data : state.currentRecording,
              loading: false
            }));
          } catch (error) {
            console.error('更新录音失败:', error);
            set({ error: '更新录音失败', loading: false });
            throw error;
          }
        },
        
        deleteRecording: async (id) => {
          set({ loading: true, error: null });
          try {
            await recordingApi.deleteRecording(id);
            set((state) => ({
              recordings: state.recordings.filter(recording => recording.id !== id),
              currentRecording: state.currentRecording?.id === id ? null : state.currentRecording,
              loading: false
            }));
          } catch (error) {
            console.error('删除录音失败:', error);
            set({ error: '删除录音失败', loading: false });
            throw error;
          }
        },
        
        uploadRecording: async (file, metadata) => {
          set({ loading: true, error: null });
          try {
            const response = await recordingApi.uploadRecording(file, metadata);
            set((state) => ({
              recordings: [...state.recordings, response.data],
              currentRecording: response.data,
              loading: false
            }));
            return response.data;
          } catch (error) {
            console.error('上传录音失败:', error);
            set({ error: '上传录音失败', loading: false });
            throw error;
          }
        },
        
        setCurrentRecording: (recording) => {
          set({ currentRecording: recording });
        },
        
        setRecordingState: (recordingState) => {
          set({ recordingState });
        },
        
        setAudioProcessingState: (audioProcessingState) => {
          set({ audioProcessingState });
        },
        
        getRecordingsByProject: (projectId) => {
          return get().recordings.filter(recording => recording.projectId === projectId);
        },
        
        startRecording: () => {
          set({ recordingState: 'recording' });
        },
        
        stopRecording: () => {
          set({ recordingState: 'stopped' });
        },
        
        pauseRecording: () => {
          set({ recordingState: 'paused' });
        },
        
        resumeRecording: () => {
          set({ recordingState: 'recording' });
        },
        
        saveRecording: (recording) => {
          set((state) => ({
            recordings: [...state.recordings, recording],
            currentRecording: recording
          }));
        }
      }),
      {
        name: 'RecordingStore',
        partialize: (state: RecordingStore) => ({ recordings: state.recordings, currentRecording: state.currentRecording })
      }
    ),
    { name: 'RecordingStore' }
  ));

// 会议纪要状态管理
interface MeetingMinutesStore {
  meetingMinutes: MeetingMinutes[];
  currentMinutes: MeetingMinutes | null;
  loading: boolean;
  error: string | null;
  fetchMeetingMinutes: (projectId?: string) => Promise<void>;
  fetchAllMeetingMinutes: () => Promise<void>;
  addMeetingMinutes: (minutes: Omit<MeetingMinutes, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateMeetingMinutes: (id: string, updates: Partial<MeetingMinutes>) => Promise<void>;
  deleteMeetingMinutes: (id: string) => Promise<void>;
  setCurrentMinutes: (minutes: MeetingMinutes | null) => void;
  getMinutesByProject: (projectId: string) => MeetingMinutes[];
  getMinutesByRecording: (recordingId: string) => MeetingMinutes | undefined;
  addComment: (minutesId: string, comment: Omit<Comment, 'id' | 'createdAt'>) => void;
}

export const useMeetingMinutesStore = create<MeetingMinutesStore>()
  (devtools(
    persist(
      (set, get) => ({
        meetingMinutes: [],
        currentMinutes: null,
        loading: false,
        error: null,
        
        fetchMeetingMinutes: async (projectId) => {
          set({ loading: true, error: null });
          try {
            const response = await minutesApi.getMinutes({ projectId });
            set({ meetingMinutes: response.data, loading: false });
          } catch (error) {
            console.error('获取会议纪要失败:', error);
            set({ error: '获取会议纪要失败', loading: false });
          }
        },
        
        fetchAllMeetingMinutes: async () => {
          set({ loading: true, error: null });
          try {
            const response = await minutesApi.getMinutes({});
            // 后端直接返回数组，不是包装在data字段中
            const data = Array.isArray(response) ? response : response.data || [];
            set({ meetingMinutes: data, loading: false });
          } catch (error) {
            console.error('获取会议纪要失败:', error);
            set({ error: '获取会议纪要失败', loading: false });
          }
        },
        
        addMeetingMinutes: async (minutesData) => {
          set({ loading: true, error: null });
          try {
            const response = await minutesApi.createMinutes(minutesData);
            set((state) => ({
              meetingMinutes: [...state.meetingMinutes, response.data],
              loading: false
            }));
          } catch (error) {
            console.error('创建会议纪要失败:', error);
            set({ error: '创建会议纪要失败', loading: false });
            throw error;
          }
        },
        
        updateMeetingMinutes: async (id, updates) => {
          set({ loading: true, error: null });
          try {
            const response = await minutesApi.updateMinutes(id, updates);
            set((state) => ({
              meetingMinutes: state.meetingMinutes.map(minutes =>
                minutes.id === id ? response.data : minutes
              ),
              currentMinutes: state.currentMinutes?.id === id ? response.data : state.currentMinutes,
              loading: false
            }));
          } catch (error) {
            console.error('更新会议纪要失败:', error);
            set({ error: '更新会议纪要失败', loading: false });
            throw error;
          }
        },
        
        deleteMeetingMinutes: async (id) => {
          set({ loading: true, error: null });
          try {
            await minutesApi.deleteMinutes(id);
            set((state) => ({
              meetingMinutes: state.meetingMinutes.filter(minutes => minutes.id !== id),
              currentMinutes: state.currentMinutes?.id === id ? null : state.currentMinutes,
              loading: false
            }));
          } catch (error) {
            console.error('删除会议纪要失败:', error);
            set({ error: '删除会议纪要失败', loading: false });
            throw error;
          }
        },
        
        setCurrentMinutes: (minutes) => {
          set({ currentMinutes: minutes });
        },
        
        getMinutesByProject: (projectId) => {
          return get().meetingMinutes.filter(minutes => minutes.projectId === projectId);
        },
        
        getMinutesByRecording: (recordingId) => {
          return get().meetingMinutes.find(minutes => minutes.recordingId === recordingId);
        },
        
        addComment: (minutesId, commentData) => {
          const newComment = {
            ...commentData,
            id: generateId(),
            createdAt: new Date()
          };
          
          set((state) => ({
            meetingMinutes: state.meetingMinutes.map(minutes =>
              minutes.id === minutesId
                ? { ...minutes, comments: [...minutes.comments, newComment] }
                : minutes
            )
          }));
        }
      }),
      {
        name: 'MeetingMinutesStore',
        partialize: (state: MeetingMinutesStore) => ({ meetingMinutes: state.meetingMinutes })
      }
    ),
    { name: 'MeetingMinutesStore' }
  ));

// 需求追踪状态管理
interface RequirementStore {
  requirements: Requirement[];
  addRequirement: (requirement: Omit<Requirement, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateRequirement: (id: string, updates: Partial<Requirement>) => void;
  deleteRequirement: (id: string) => void;
  addChange: (requirementId: string, change: RequirementChange) => void;
  getRequirementsByProject: (projectId: string) => Requirement[];
}

export const useRequirementStore = create<RequirementStore>()
  (devtools(
    persist(
      (set, get) => ({
        requirements: [],
        
        addRequirement: (requirementData) => {
          const newRequirement: Requirement = {
            ...requirementData,
            id: generateId(),
            createdAt: new Date(),
            updatedAt: new Date()
          };
          
          set((state) => ({
            requirements: [...state.requirements, newRequirement]
          }));
        },
        
        updateRequirement: (id, updates) => {
          set((state) => ({
            requirements: state.requirements.map(requirement =>
              requirement.id === id ? { ...requirement, ...updates, updatedAt: new Date() } : requirement
            )
          }));
        },
        
        deleteRequirement: (id) => {
          set((state) => ({
            requirements: state.requirements.filter(requirement => requirement.id !== id)
          }));
        },
        
        addChange: (requirementId, change) => {
          set((state) => ({
            requirements: state.requirements.map(requirement =>
              requirement.id === requirementId
                ? { ...requirement, changes: [...requirement.changes, change] }
                : requirement
            )
          }));
        },
        
        getRequirementsByProject: (projectId) => {
          return get().requirements.filter(requirement => requirement.projectId === projectId);
        }
      }),
      {
        name: 'RequirementStore',
        partialize: (state: RequirementStore) => ({ requirements: state.requirements })
      }
    ),
    { name: 'RequirementStore' }
  ));

// 时间线状态管理
interface TimelineStore {
  timelineEvents: TimelineEvent[];
  milestones: Milestone[];
  addTimelineEvent: (event: Omit<TimelineEvent, 'id'>) => void;
  updateTimelineEvent: (id: string, updates: Partial<TimelineEvent>) => void;
  deleteTimelineEvent: (id: string) => void;
  addMilestone: (milestone: Omit<Milestone, 'id'>) => void;
  updateMilestone: (id: string, updates: Partial<Milestone>) => void;
  deleteMilestone: (id: string) => void;
  getEventsByProject: (projectId: string) => TimelineEvent[];
  getMilestonesByProject: (projectId: string) => Milestone[];
}

export const useTimelineStore = create<TimelineStore>()
  (devtools(
    persist(
      (set, get) => ({
        timelineEvents: [],
        milestones: [],
        
        addTimelineEvent: (eventData) => {
          const newEvent: TimelineEvent = {
            ...eventData,
            id: generateId()
          };
          
          set((state) => ({
            timelineEvents: [...state.timelineEvents, newEvent]
          }));
        },
        
        updateTimelineEvent: (id, updates) => {
          set((state) => ({
            timelineEvents: state.timelineEvents.map(event =>
              event.id === id ? { ...event, ...updates } : event
            )
          }));
        },
        
        deleteTimelineEvent: (id) => {
          set((state) => ({
            timelineEvents: state.timelineEvents.filter(event => event.id !== id)
          }));
        },
        
        addMilestone: (milestoneData) => {
          const newMilestone: Milestone = {
            ...milestoneData,
            id: generateId()
          };
          
          set((state) => ({
            milestones: [...state.milestones, newMilestone]
          }));
        },
        
        updateMilestone: (id, updates) => {
          set((state) => ({
            milestones: state.milestones.map(milestone =>
              milestone.id === id ? { ...milestone, ...updates } : milestone
            )
          }));
        },
        
        deleteMilestone: (id) => {
          set((state) => ({
            milestones: state.milestones.filter(milestone => milestone.id !== id)
          }));
        },
        
        getEventsByProject: (projectId) => {
          return get().timelineEvents.filter(event => event.projectId === projectId);
        },
        
        getMilestonesByProject: (projectId) => {
          return get().milestones.filter(milestone => milestone.projectId === projectId);
        }
      }),
      {
        name: 'TimelineStore',
        partialize: (state: TimelineStore) => ({ timelineEvents: state.timelineEvents, milestones: state.milestones })
      }
    ),
    { name: 'TimelineStore' }
  ));

// 通知状态管理
interface NotificationStore {
  notifications: Notification[];
  addNotification: (notification: Omit<Notification, 'id' | 'createdAt' | 'read'>) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  deleteNotification: (id: string) => void;
  clearAll: () => void;
  getUnreadCount: () => number;
}

export const useNotificationStore = create<NotificationStore>()
  (devtools(
    (set, get) => ({
      notifications: [],
      
      addNotification: (notificationData) => {
        const newNotification: Notification = {
          ...notificationData,
          id: generateId(),
          createdAt: new Date(),
          read: false
        };
        
        set((state) => ({
          notifications: [newNotification, ...state.notifications]
        }));
      },
      
      markAsRead: (id) => {
        set((state) => ({
          notifications: state.notifications.map(notification =>
            notification.id === id ? { ...notification, read: true } : notification
          )
        }));
      },
      
      markAllAsRead: () => {
        set((state) => ({
          notifications: state.notifications.map(notification => ({ ...notification, read: true }))
        }));
      },
      
      deleteNotification: (id) => {
        set((state) => ({
          notifications: state.notifications.filter(notification => notification.id !== id)
        }));
      },
      
      clearAll: () => {
        set({ notifications: [] });
      },
      
      getUnreadCount: () => {
        return get().notifications.filter(notification => !notification.read).length;
      }
    }),
    { name: 'NotificationStore' }
  ));