import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess, checkResourceOwner } from '@/middleware/auth';
import { AIService } from '@/services/aiService';
import { getWebSocketService } from '@/services/websocket';
import { MinutesStatus } from '@prisma/client';

const router = Router();

// 验证模式
const createMinutesSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long'),
  content: z.string().optional(),
  recordingId: z.string().uuid('Invalid recording ID').optional(),
  projectId: z.string().uuid('Invalid project ID'),
  meetingDate: z.string().datetime().optional(),
  participants: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional()
});

const updateMinutesSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long').optional(),
  content: z.string().optional(),
  status: z.enum(['DRAFT', 'REVIEW', 'APPROVED', 'ARCHIVED']).optional(),
  meetingDate: z.string().datetime().optional(),
  participants: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional()
});

const generateMinutesSchema = z.object({
  recordingId: z.string().uuid('Invalid recording ID'),
  projectId: z.string().uuid('Invalid project ID'),
  title: z.string().min(1, 'Title is required').max(200, 'Title too long').optional(),
  template: z.enum(['standard', 'detailed', 'summary', 'action_items']).default('standard'),
  language: z.enum(['en', 'zh', 'auto']).default('auto'),
  includeTimestamps: z.boolean().default(false),
  extractActionItems: z.boolean().default(true),
  extractDecisions: z.boolean().default(true),
  extractKeyPoints: z.boolean().default(true)
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  search: z.string().optional(),
  status: z.enum(['DRAFT', 'REVIEW', 'APPROVED', 'ARCHIVED']).optional(),
  projectId: z.string().uuid().optional(),
  recordingId: z.string().uuid().optional(),
  sortBy: z.enum(['title', 'createdAt', 'updatedAt', 'meetingDate']).default('createdAt').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc').optional(),
  tags: z.string().optional()
});

// 获取会议纪要列表
router.get('/', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    status,
    projectId,
    recordingId,
    sortBy = 'createdAt',
    sortOrder = 'desc',
    tags
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  const userId = req.user!.id;
  
  // 构建查询条件
  const where: any = {
    OR: [
      { userId },
      {
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      }
    ]
  };
  
  if (search) {
    where.AND = [
      where.OR ? { OR: where.OR } : {},
      {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { content: { contains: search, mode: 'insensitive' } }
        ]
      }
    ];
    delete where.OR;
  }
  
  if (status) {
    where.status = status;
  }
  
  if (projectId) {
    where.projectId = projectId;
  }
  
  if (recordingId) {
    where.recordingId = recordingId;
  }
  
  if (tags) {
    const tagArray = tags.split(',').map(tag => tag.trim());
    where.tags = {
      hasSome: tagArray
    };
  }
  
  // 获取会议纪要列表
  const [minutes, total] = await Promise.all([
    prisma.meetingMinutes.findMany({
      where,
      select: {
        id: true,
        title: true,
        status: true,
        meetingDate: true,
        participants: true,
        tags: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        project: {
          select: {
            id: true,
            name: true
          }
        },
        recording: {
          select: {
            id: true,
            title: true,
            duration: true
          }
        },
        _count: {
          select: {
            versions: true,
            comments: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.meetingMinutes.count({ where })
  ]);
  
  sendPaginatedResponse(res, minutes, total, page, limit, 'Meeting minutes retrieved successfully');
}));

// 创建会议纪要
router.post('/', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = createMinutesSchema.parse(req.body);
  const { title, content, recordingId, projectId, meetingDate, participants, tags } = validatedData;
  const userId = req.user!.id;
  
  // 验证项目访问权限
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } }
      ]
    }
  });
  
  if (!project) {
    throw new NotFoundError('Project not found or access denied');
  }
  
  // 如果指定了录音，验证录音访问权限
  if (recordingId) {
    const recording = await prisma.recording.findFirst({
      where: {
        id: recordingId,
        OR: [
          { userId },
          {
            project: {
              OR: [
                { ownerId: userId },
                { members: { some: { userId } } }
              ]
            }
          }
        ]
      }
    });
    
    if (!recording) {
      throw new NotFoundError('Recording not found or access denied');
    }
  }
  
  // 创建会议纪要
  const minutes = await prisma.meetingMinutes.create({
    data: {
      title,
      content: content || '',
      recordingId,
      projectId,
      userId,
      status: 'DRAFT',
      meetingDate: meetingDate ? new Date(meetingDate) : new Date(),
      participants: participants || [],
      tags: tags || []
    },
    select: {
      id: true,
      title: true,
      content: true,
      status: true,
      meetingDate: true,
      participants: true,
      tags: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      project: {
        select: {
          id: true,
          name: true
        }
      },
      recording: {
        select: {
          id: true,
          title: true
        }
      }
    }
  });
  
  // 创建初始版本
  await prisma.minutesVersion.create({
    data: {
      minutesId: minutes.id,
      content: content || '',
      version: 1,
      createdBy: userId,
      changeLog: 'Initial version'
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'MINUTES_CREATE',
      resource: 'MeetingMinutes',
      resourceId: minutes.id,
      newData: JSON.stringify({
        title,
        projectId,
        projectName: project.name,
        recordingId
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Meeting minutes created: ${title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, minutes, 'Meeting minutes created successfully', 201);
}));

// AI生成会议纪要
router.post('/generate', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = generateMinutesSchema.parse(req.body);
  const {
    recordingId,
    projectId,
    title,
    template,
    language,
    includeTimestamps,
    extractActionItems,
    extractDecisions,
    extractKeyPoints
  } = validatedData;
  const userId = req.user!.id;
  
  // 验证录音和转录
  const recording = await prisma.recording.findFirst({
    where: {
      id: recordingId,
      OR: [
        { userId },
        {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      ]
    },
    include: {
      transcription: true,
      project: {
        select: {
          id: true,
          name: true
        }
      }
    }
  });
  
  if (!recording) {
    throw new NotFoundError('Recording not found or access denied');
  }
  
  if (!recording.transcription || recording.transcription.status !== 'COMPLETED') {
    throw new ValidationError('Recording must have completed transcription');
  }
  
  // 验证项目访问权限
  if (projectId !== recording.projectId) {
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    });
    
    if (!project) {
      throw new NotFoundError('Project not found or access denied');
    }
  }
  
  // 创建会议纪要记录
  const minutes = await prisma.meetingMinutes.create({
    data: {
      title: title || `Meeting Minutes - ${recording.title}`,
      content: '',
      recordingId,
      projectId,
      userId,
      status: 'DRAFT',
      meetingDate: new Date(),
      participants: [],
      tags: ['ai-generated']
    },
    select: {
      id: true,
      title: true,
      projectId: true
    }
  });
  
  // 异步生成纪要内容
  generateMinutesAsync(minutes.id, recording.transcription.content, {
    template,
    language,
    includeTimestamps,
    extractActionItems,
    extractDecisions,
    extractKeyPoints
  });
  
  sendSuccessResponse(res, {
    id: minutes.id,
    title: minutes.title,
    status: 'GENERATING',
    message: 'Meeting minutes generation started'
  }, 'Meeting minutes generation started', 201);
}));

// 获取单个会议纪要详情
router.get('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const minutes = await prisma.meetingMinutes.findFirst({
    where: {
      id,
      OR: [
        { userId },
        {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      ]
    },
    select: {
      id: true,
      title: true,
      content: true,
      status: true,
      meetingDate: true,
      participants: true,
      tags: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      project: {
        select: {
          id: true,
          name: true,
          description: true
        }
      },
      recording: {
        select: {
          id: true,
          title: true,
          duration: true,
          createdAt: true
        }
      },
      versions: {
        select: {
          id: true,
          version: true,
          changeLog: true,
          createdAt: true,
          createdBy: true,
          creator: {
            select: {
              name: true,
              email: true
            }
          }
        },
        orderBy: { version: 'desc' },
        take: 10
      },
      comments: {
        select: {
          id: true,
          content: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: 20
      }
    }
  });
  
  if (!minutes) {
    throw new NotFoundError('Meeting minutes not found');
  }
  
  sendSuccessResponse(res, minutes, 'Meeting minutes details retrieved successfully');
}));

// 更新会议纪要
router.put('/:id', authMiddleware, checkResourceOwner('meetingMinutes'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateMinutesSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 获取当前版本信息
  const currentMinutes = await prisma.meetingMinutes.findUnique({
    where: { id },
    select: {
      content: true,
      versions: {
        orderBy: { version: 'desc' },
        take: 1,
        select: { version: true }
      }
    }
  });
  
  if (!currentMinutes) {
    throw new NotFoundError('Meeting minutes not found');
  }
  
  // 更新会议纪要
  const updatedMinutes = await prisma.meetingMinutes.update({
    where: { id },
    data: {
      ...validatedData,
      status: validatedData.status as MinutesStatus | undefined,
      meetingDate: validatedData.meetingDate ? new Date(validatedData.meetingDate) : undefined
    },
    select: {
      id: true,
      title: true,
      content: true,
      status: true,
      meetingDate: true,
      participants: true,
      tags: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      project: {
        select: {
          id: true,
          name: true
        }
      }
    }
  });
  
  // 如果内容有变化，创建新版本
  if (validatedData.content && validatedData.content !== currentMinutes.content) {
    const nextVersion = (currentMinutes.versions[0]?.version || 0) + 1;
    
    await prisma.minutesVersion.create({
      data: {
        minutesId: id,
        content: validatedData.content,
        version: nextVersion,
        createdBy: userId,
        changeLog: `Updated by ${req.user!.name}`
      }
    });
  }
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'MINUTES_UPDATE',
      resource: 'MeetingMinutes',
      resourceId: id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知WebSocket客户端
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(updatedMinutes.project.id, {
      type: 'minutes_updated',
      minutes: updatedMinutes,
      updatedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Meeting minutes updated: ${updatedMinutes.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedMinutes, 'Meeting minutes updated successfully');
}));

// 删除会议纪要
router.delete('/:id', authMiddleware, checkResourceOwner('meetingMinutes'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 获取会议纪要信息
  const minutes = await prisma.meetingMinutes.findUnique({
    where: { id },
    select: {
      title: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!minutes) {
    throw new NotFoundError('Meeting minutes not found');
  }
  
  // 删除相关数据
  await prisma.$transaction(async (tx) => {
    // 删除评论
    await tx.comment.deleteMany({
      where: { minutesId: id }
    });
    
    // 删除版本
    await tx.minutesVersion.deleteMany({
      where: { minutesId: id }
    });
    
    // 删除会议纪要
    await tx.meetingMinutes.delete({
      where: { id }
    });
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'MINUTES_DELETE',
      resource: 'MeetingMinutes',
      resourceId: id,
      newData: JSON.stringify({
        title: minutes.title,
        projectName: minutes.project?.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Meeting minutes deleted: ${minutes.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Meeting minutes deleted successfully');
}));

// 获取会议纪要版本历史
router.get('/:id/versions', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 验证访问权限
  const minutes = await prisma.meetingMinutes.findFirst({
    where: {
      id,
      OR: [
        { userId },
        {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      ]
    },
    select: { id: true }
  });
  
  if (!minutes) {
    throw new NotFoundError('Meeting minutes not found');
  }
  
  const versions = await prisma.minutesVersion.findMany({
    where: { minutesId: id },
    select: {
      id: true,
      version: true,
      content: true,
      changeLog: true,
      createdAt: true,
      creator: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    },
    orderBy: { version: 'desc' }
  });
  
  sendSuccessResponse(res, versions, 'Meeting minutes versions retrieved successfully');
}));

// 恢复到指定版本
router.post('/:id/versions/:versionId/restore', authMiddleware, checkResourceOwner('meetingMinutes'), asyncHandler(async (req, res) => {
  const { id, versionId } = req.params;
  const userId = req.user!.id;
  
  // 获取指定版本
  const version = await prisma.minutesVersion.findFirst({
    where: {
      id: versionId,
      minutesId: id
    },
    select: {
      content: true,
      version: true
    }
  });
  
  if (!version) {
    throw new NotFoundError('Version not found');
  }
  
  // 获取当前最新版本号
  const latestVersion = await prisma.minutesVersion.findFirst({
    where: { minutesId: id },
    orderBy: { version: 'desc' },
    select: { version: true }
  });
  
  const nextVersion = (latestVersion?.version || 0) + 1;
  
  // 更新会议纪要内容
  const updatedMinutes = await prisma.meetingMinutes.update({
    where: { id },
    data: { content: version.content }
  });
  
  // 创建新版本记录
  await prisma.minutesVersion.create({
    data: {
      minutesId: id,
      content: version.content,
      version: nextVersion,
      createdBy: userId,
      changeLog: `Restored to version ${version.version}`
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'MINUTES_VERSION_RESTORE',
      resource: 'MeetingMinutes',
      resourceId: id,
      newData: JSON.stringify({
        restoredToVersion: version.version,
        newVersion: nextVersion
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Meeting minutes restored to version ${version.version} by ${req.user!.email}`);
  
  sendSuccessResponse(res, {
    id: updatedMinutes.id,
    content: updatedMinutes.content,
    restoredToVersion: version.version,
    newVersion: nextVersion
  }, 'Meeting minutes restored successfully');
}));

// 异步生成会议纪要内容
async function generateMinutesAsync(
  minutesId: string,
  transcriptionContent: string,
  options: {
    template: string;
    language: string;
    includeTimestamps: boolean;
    extractActionItems: boolean;
    extractDecisions: boolean;
    extractKeyPoints: boolean;
  }
): Promise<void> {
  try {
    // 通知开始生成
    try {
      const webSocketService = getWebSocketService();
      const minutes = await prisma.meetingMinutes.findUnique({
        where: { id: minutesId },
        select: { userId: true, projectId: true }
      });
      
      if (minutes) {
        webSocketService.emitMinutesGenerationProgress(minutes.userId, {
          minutesId,
          status: 'PROCESSING',
          message: 'Generating meeting minutes...'
        });
      }
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
    
    // 调用AI服务生成纪要
    const aiService = new AIService();
    const startTime = Date.now();
    
    const result = await aiService.generateMeetingMinutes({
      transcription: transcriptionContent,
      template: options.template,
      language: options.language,
      includeTimestamps: options.includeTimestamps,
      extractActionItems: options.extractActionItems,
      extractDecisions: options.extractDecisions,
      extractKeyPoints: options.extractKeyPoints
    });
    
    const processingTime = Date.now() - startTime;
    
    // 更新会议纪要内容
    const updatedMinutes = await prisma.meetingMinutes.update({
      where: { id: minutesId },
      data: {
        content: result.content,
        status: 'DRAFT',
        participants: result.participants || [],
        tags: [...(result.tags || []), 'ai-generated']
      },
      select: {
        id: true,
        title: true,
        content: true,
        userId: true,
        projectId: true
      }
    });
    
    // 创建版本记录
    await prisma.minutesVersion.create({
      data: {
        minutesId,
        content: result.content,
        version: 1,
        createdBy: updatedMinutes.userId,
        changeLog: 'AI generated content'
      }
    });
    
    // 通知生成完成
    try {
      const webSocketService = getWebSocketService();
      webSocketService.emitMinutesGenerationProgress(updatedMinutes.userId, {
        minutesId,
        status: 'COMPLETED',
        message: 'Meeting minutes generated successfully',
        result: {
          content: result.content,
          processingTime
        }
      });
      
      // 通知项目成员
      webSocketService.emitProjectUpdate(updatedMinutes.projectId, {
        type: 'minutes_generated',
        minutes: updatedMinutes,
        generatedBy: 'AI'
      });
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
    
    logger.info(`Meeting minutes generated successfully: ${minutesId}`);
  } catch (error) {
    logger.error(`Failed to generate meeting minutes ${minutesId}:`, error);
    
    // 更新状态为失败
    await prisma.meetingMinutes.update({
      where: { id: minutesId },
      data: {
        status: 'DRAFT',
        content: 'Failed to generate meeting minutes. Please try again or create manually.'
      }
    });
    
    // 通知生成失败
    try {
      const webSocketService = getWebSocketService();
      const minutes = await prisma.meetingMinutes.findUnique({
        where: { id: minutesId },
        select: { userId: true }
      });
      
      if (minutes) {
        webSocketService.emitMinutesGenerationProgress(minutes.userId, {
          minutesId,
          status: 'FAILED',
          message: 'Failed to generate meeting minutes',
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    } catch (wsError) {
      logger.warn('Failed to send WebSocket notification:', wsError);
    }
  }
}

export default router;