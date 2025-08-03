import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess } from '@/middleware/auth';
import { getWebSocketService } from '@/services/websocket';
import { TimelineEventType } from '@prisma/client';

const router = Router();

// 验证模式
const createEventSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long'),
  description: z.string().max(1000, 'Description too long').optional(),
  projectId: z.string().uuid('Invalid project ID'),
  eventType: z.enum(['MILESTONE', 'MEETING', 'DEADLINE', 'RELEASE', 'REVIEW', 'OTHER']),
  eventDate: z.string().datetime('Invalid date format'),
  location: z.string().max(200, 'Location too long').optional(),
  attendees: z.array(z.string().uuid()).optional(),
  metadata: z.record(z.any()).optional(),
  isAllDay: z.boolean().default(false),
  reminderMinutes: z.number().min(0).max(10080).optional(), // 最多7天提醒
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color format').optional(),
  tags: z.array(z.string()).optional()
});

const updateEventSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long').optional(),
  description: z.string().max(1000, 'Description too long').optional(),
  eventType: z.enum(['MILESTONE', 'MEETING', 'DEADLINE', 'RELEASE', 'REVIEW', 'OTHER']).optional(),
  eventDate: z.string().datetime('Invalid date format').optional(),
  location: z.string().max(200, 'Location too long').optional(),
  attendees: z.array(z.string().uuid()).optional(),
  metadata: z.record(z.any()).optional(),
  isAllDay: z.boolean().optional(),
  reminderMinutes: z.number().min(0).max(10080).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid color format').optional(),
  tags: z.array(z.string()).optional()
});

const createMilestoneSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long'),
  description: z.string().max(1000, 'Description too long').optional(),
  projectId: z.string().uuid('Invalid project ID'),
  dueDate: z.string().datetime('Invalid date format'),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('PENDING'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  requirements: z.array(z.string().uuid()).optional(),
  assigneeId: z.string().uuid().optional(),
  completionPercentage: z.number().min(0).max(100).default(0),
  tags: z.array(z.string()).optional()
});

const updateMilestoneSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long').optional(),
  description: z.string().max(1000, 'Description too long').optional(),
  dueDate: z.string().datetime('Invalid date format').optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  requirements: z.array(z.string().uuid()).optional(),
  assigneeId: z.string().uuid().optional(),
  completionPercentage: z.number().min(0).max(100).optional(),
  tags: z.array(z.string()).optional()
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  search: z.string().optional(),
  eventType: z.enum(['MILESTONE', 'MEETING', 'DEADLINE', 'RELEASE', 'REVIEW', 'OTHER']).optional(),
  projectId: z.string().uuid().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  sortBy: z.enum(['title', 'eventDate', 'createdAt', 'eventType']).default('eventDate').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc').optional(),
  tags: z.string().optional(),
  upcoming: z.string().transform(val => val === 'true').optional()
});

// 获取时间线事件列表
router.get('/events', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    eventType,
    projectId,
    startDate,
    endDate,
    sortBy = 'eventDate',
    sortOrder = 'asc',
    tags,
    upcoming
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  const userId = req.user!.id;
  
  // 构建查询条件
  const where: any = {
    project: {
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } }
      ]
    }
  };
  
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } }
    ];
  }
  
  if (eventType) {
    where.eventType = eventType;
  }
  
  if (projectId) {
    where.projectId = projectId;
  }
  
  if (startDate || endDate) {
    where.eventDate = {};
    if (startDate) {
      where.eventDate.gte = new Date(startDate);
    }
    if (endDate) {
      where.eventDate.lte = new Date(endDate);
    }
  }
  
  if (upcoming) {
    where.eventDate = {
      gte: new Date()
    };
  }
  
  if (tags) {
    const tagArray = tags.split(',').map(tag => tag.trim());
    where.tags = {
      hasSome: tagArray
    };
  }
  
  // 获取事件列表
  const [events, total] = await Promise.all([
    prisma.timelineEvent.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        eventType: true,
        eventDate: true,
        location: true,
        isAllDay: true,
        reminderMinutes: true,
        color: true,
        tags: true,
        metadata: true,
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
        attendees: {
          select: {
            id: true,
            name: true,
            email: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.timelineEvent.count({ where })
  ]);
  
  sendPaginatedResponse(res, events, total, page, limit, 'Timeline events retrieved successfully');
}));

// 创建时间线事件
router.post('/events', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = createEventSchema.parse(req.body);
  const { title, description, projectId, eventType, eventDate, location, attendees, metadata, isAllDay, reminderMinutes, color, tags } = validatedData;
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
  
  // 验证参与者是否是项目成员
  if (attendees && attendees.length > 0) {
    const projectMembers = await prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [
          { ownerId: { in: attendees } },
          { members: { some: { userId: { in: attendees } } } }
        ]
      },
      select: {
        ownerId: true,
        members: {
          select: {
            userId: true
          }
        }
      }
    });
    
    const allMemberIds = [projectMembers?.ownerId, ...(projectMembers?.members.map(m => m.userId) || [])];
    const invalidAttendees = attendees.filter(id => !allMemberIds.includes(id));
    
    if (invalidAttendees.length > 0) {
      throw new ValidationError('Some attendees are not project members');
    }
  }
  
  // 创建时间线事件
  const event = await prisma.timelineEvent.create({
    data: {
      title,
      description: description || '',
      projectId,
      userId,
      eventType: eventType as TimelineEventType,
      eventDate: new Date(eventDate),
      location,
      isAllDay,
      reminderMinutes,
      color,
      tags: tags || [],
      metadata: metadata || {},
      attendees: attendees ? {
        connect: attendees.map(id => ({ id }))
      } : undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      eventType: true,
      eventDate: true,
      location: true,
      isAllDay: true,
      reminderMinutes: true,
      color: true,
      tags: true,
      metadata: true,
      createdAt: true,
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
      attendees: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'TIMELINE_EVENT_CREATE',
      resource: 'TimelineEvent',
      resourceId: event.id,
      newData: JSON.stringify({
        title,
        eventType,
        eventDate,
        projectName: project.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(projectId, {
      type: 'timeline_event_created',
      event,
      createdBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Timeline event created: ${title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, event, 'Timeline event created successfully', 201);
}));

// 获取单个时间线事件详情
router.get('/events/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const event = await prisma.timelineEvent.findFirst({
    where: {
      id,
      project: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    },
    select: {
      id: true,
      title: true,
      description: true,
      eventType: true,
      eventDate: true,
      location: true,
      isAllDay: true,
      reminderMinutes: true,
      color: true,
      tags: true,
      metadata: true,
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
      attendees: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
  
  if (!event) {
    throw new NotFoundError('Timeline event not found');
  }
  
  sendSuccessResponse(res, event, 'Timeline event details retrieved successfully');
}));

// 更新时间线事件
router.put('/events/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateEventSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 验证访问权限
  const existingEvent = await prisma.timelineEvent.findFirst({
    where: {
      id,
      project: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    },
    select: {
      id: true,
      title: true,
      projectId: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!existingEvent) {
    throw new NotFoundError('Timeline event not found or access denied');
  }
  
  // 验证参与者是否是项目成员
  if (validatedData.attendees && validatedData.attendees.length > 0) {
    const projectMembers = await prisma.project.findFirst({
      where: {
        id: existingEvent.projectId,
        OR: [
          { ownerId: { in: validatedData.attendees } },
          { members: { some: { userId: { in: validatedData.attendees } } } }
        ]
      },
      select: {
        ownerId: true,
        members: {
          select: {
            userId: true
          }
        }
      }
    });
    
    const allMemberIds = [projectMembers?.ownerId, ...(projectMembers?.members.map(m => m.userId) || [])];
    const invalidAttendees = validatedData.attendees.filter(id => !allMemberIds.includes(id));
    
    if (invalidAttendees.length > 0) {
      throw new ValidationError('Some attendees are not project members');
    }
  }
  
  // 更新时间线事件
  const updatedEvent = await prisma.timelineEvent.update({
    where: { id },
    data: {
      ...validatedData,
      eventType: validatedData.eventType as TimelineEventType | undefined,
      eventDate: validatedData.eventDate ? new Date(validatedData.eventDate) : undefined,
      attendees: validatedData.attendees ? {
        set: validatedData.attendees.map(id => ({ id }))
      } : undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      eventType: true,
      eventDate: true,
      location: true,
      isAllDay: true,
      reminderMinutes: true,
      color: true,
      tags: true,
      metadata: true,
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
      attendees: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'TIMELINE_EVENT_UPDATE',
      resource: 'TimelineEvent',
      resourceId: id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(existingEvent.projectId, {
      type: 'timeline_event_updated',
      event: updatedEvent,
      updatedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Timeline event updated: ${updatedEvent.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedEvent, 'Timeline event updated successfully');
}));

// 删除时间线事件
router.delete('/events/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 验证访问权限（只有创建者或项目所有者可以删除）
  const event = await prisma.timelineEvent.findFirst({
    where: {
      id,
      OR: [
        { userId },
        {
          project: {
            ownerId: userId
          }
        }
      ]
    },
    select: {
      title: true,
      projectId: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!event) {
    throw new NotFoundError('Timeline event not found or access denied');
  }
  
  // 删除时间线事件
  await prisma.timelineEvent.delete({
    where: { id }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'TIMELINE_EVENT_DELETE',
      resource: 'TimelineEvent',
      resourceId: id,
      newData: JSON.stringify({
        title: event.title,
        projectName: event.project?.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Timeline event deleted: ${event.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Timeline event deleted successfully');
}));

// 获取里程碑列表
router.get('/milestones', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    projectId,
    sortBy = 'dueDate',
    sortOrder = 'asc'
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  const userId = req.user!.id;
  
  // 构建查询条件
  const where: any = {
    project: {
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } }
      ]
    }
  };
  
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } }
    ];
  }
  
  if (projectId) {
    where.projectId = projectId;
  }
  
  // 获取里程碑列表
  const [milestones, total] = await Promise.all([
    prisma.milestone.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        dueDate: true,
        status: true,
        priority: true,
        completionPercentage: true,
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
        assignee: {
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
        _count: {
          select: {
            requirements: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.milestone.count({ where })
  ]);
  
  // 添加逾期标识
  const milestonesWithOverdue = milestones.map(milestone => ({
    ...milestone,
    isOverdue: milestone.dueDate && milestone.status !== 'COMPLETED' && new Date(milestone.dueDate) < new Date()
  }));
  
  sendPaginatedResponse(res, milestonesWithOverdue, total, page, limit, 'Milestones retrieved successfully');
}));

// 创建里程碑
router.post('/milestones', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = createMilestoneSchema.parse(req.body);
  const { title, description, projectId, dueDate, status, priority, requirements, assigneeId, completionPercentage, tags } = validatedData;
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
  
  // 验证负责人是否是项目成员
  if (assigneeId) {
    const isProjectMember = await prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [
          { ownerId: assigneeId },
          { members: { some: { userId: assigneeId } } }
        ]
      }
    });
    
    if (!isProjectMember) {
      throw new ValidationError('Assignee must be a project member');
    }
  }
  
  // 验证需求是否属于该项目
  if (requirements && requirements.length > 0) {
    const validRequirements = await prisma.requirement.findMany({
      where: {
        id: { in: requirements },
        projectId
      },
      select: { id: true }
    });
    
    if (validRequirements.length !== requirements.length) {
      throw new ValidationError('Some requirements do not belong to this project');
    }
  }
  
  // 创建里程碑
  const milestone = await prisma.milestone.create({
    data: {
      title,
      description: description || '',
      projectId,
      userId,
      dueDate: new Date(dueDate),
      status: status as any,
      priority: priority as any,
      assigneeId,
      completionPercentage,
      tags: tags || [],
      requirements: requirements ? {
        connect: requirements.map(id => ({ id }))
      } : undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      dueDate: true,
      status: true,
      priority: true,
      completionPercentage: true,
      tags: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      assignee: {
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
      requirements: {
        select: {
          id: true,
          title: true,
          status: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'MILESTONE_CREATE',
      resource: 'Milestone',
      resourceId: milestone.id,
      newData: JSON.stringify({
        title,
        dueDate,
        status,
        priority,
        projectName: project.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(projectId, {
      type: 'milestone_created',
      milestone,
      createdBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Milestone created: ${title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, milestone, 'Milestone created successfully', 201);
}));

// 获取单个里程碑详情
router.get('/milestones/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const milestone = await prisma.milestone.findFirst({
    where: {
      id,
      project: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    },
    select: {
      id: true,
      title: true,
      description: true,
      dueDate: true,
      status: true,
      priority: true,
      completionPercentage: true,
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
      assignee: {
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
      requirements: {
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          dueDate: true
        }
      }
    }
  });
  
  if (!milestone) {
    throw new NotFoundError('Milestone not found');
  }
  
  // 添加逾期标识
  const milestoneWithOverdue = {
    ...milestone,
    isOverdue: milestone.dueDate && milestone.status !== 'COMPLETED' && new Date(milestone.dueDate) < new Date()
  };
  
  sendSuccessResponse(res, milestoneWithOverdue, 'Milestone details retrieved successfully');
}));

// 更新里程碑
router.put('/milestones/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateMilestoneSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 验证访问权限
  const existingMilestone = await prisma.milestone.findFirst({
    where: {
      id,
      project: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    },
    select: {
      id: true,
      title: true,
      projectId: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!existingMilestone) {
    throw new NotFoundError('Milestone not found or access denied');
  }
  
  // 验证负责人是否是项目成员
  if (validatedData.assigneeId) {
    const isProjectMember = await prisma.project.findFirst({
      where: {
        id: existingMilestone.projectId,
        OR: [
          { ownerId: validatedData.assigneeId },
          { members: { some: { userId: validatedData.assigneeId } } }
        ]
      }
    });
    
    if (!isProjectMember) {
      throw new ValidationError('Assignee must be a project member');
    }
  }
  
  // 验证需求是否属于该项目
  if (validatedData.requirements && validatedData.requirements.length > 0) {
    const validRequirements = await prisma.requirement.findMany({
      where: {
        id: { in: validatedData.requirements },
        projectId: existingMilestone.projectId
      },
      select: { id: true }
    });
    
    if (validRequirements.length !== validatedData.requirements.length) {
      throw new ValidationError('Some requirements do not belong to this project');
    }
  }
  
  // 更新里程碑
  const updatedMilestone = await prisma.milestone.update({
    where: { id },
    data: {
      ...validatedData,
      dueDate: validatedData.dueDate ? new Date(validatedData.dueDate) : undefined,
      status: validatedData.status as any,
      priority: validatedData.priority as any,
      requirements: validatedData.requirements ? {
        set: validatedData.requirements.map(id => ({ id }))
      } : undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      dueDate: true,
      status: true,
      priority: true,
      completionPercentage: true,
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
      assignee: {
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
      requirements: {
        select: {
          id: true,
          title: true,
          status: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'MILESTONE_UPDATE',
      resource: 'Milestone',
      resourceId: id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(existingMilestone.projectId, {
      type: 'milestone_updated',
      milestone: updatedMilestone,
      updatedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Milestone updated: ${updatedMilestone.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedMilestone, 'Milestone updated successfully');
}));

// 删除里程碑
router.delete('/milestones/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 验证访问权限（只有创建者或项目所有者可以删除）
  const milestone = await prisma.milestone.findFirst({
    where: {
      id,
      OR: [
        { userId },
        {
          project: {
            ownerId: userId
          }
        }
      ]
    },
    select: {
      title: true,
      projectId: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!milestone) {
    throw new NotFoundError('Milestone not found or access denied');
  }
  
  // 删除里程碑
  await prisma.milestone.delete({
    where: { id }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'MILESTONE_DELETE',
      resource: 'Milestone',
      resourceId: id,
      newData: JSON.stringify({
        title: milestone.title,
        projectName: milestone.project?.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Milestone deleted: ${milestone.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Milestone deleted successfully');
}));

// 获取项目时间线概览
router.get('/overview/:projectId', authMiddleware, checkProjectAccess('read'), asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  const { startDate, endDate } = req.query;
  
  // 构建日期范围
  const dateFilter: any = {};
  if (startDate) {
    dateFilter.gte = new Date(startDate as string);
  }
  if (endDate) {
    dateFilter.lte = new Date(endDate as string);
  }
  
  // 获取时间线事件和里程碑
  const [events, milestones] = await Promise.all([
    prisma.timelineEvent.findMany({
      where: {
        projectId,
        ...(Object.keys(dateFilter).length > 0 ? { eventDate: dateFilter } : {})
      },
      select: {
        id: true,
        title: true,
        eventType: true,
        eventDate: true,
        color: true,
        isAllDay: true
      },
      orderBy: { eventDate: 'asc' }
    }),
    prisma.milestone.findMany({
      where: {
        projectId,
        ...(Object.keys(dateFilter).length > 0 ? { dueDate: dateFilter } : {})
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        status: true,
        priority: true,
        completionPercentage: true
      },
      orderBy: { dueDate: 'asc' }
    })
  ]);
  
  // 合并并排序时间线数据
  const timeline = [
    ...events.map(event => ({
      id: event.id,
      title: event.title,
      type: 'event',
      subType: event.eventType,
      date: event.eventDate,
      color: event.color,
      isAllDay: event.isAllDay
    })),
    ...milestones.map(milestone => ({
      id: milestone.id,
      title: milestone.title,
      type: 'milestone',
      subType: milestone.status,
      date: milestone.targetDate,
      progress: milestone.progress,
      isOverdue: milestone.targetDate && milestone.status !== 'COMPLETED' && new Date(milestone.targetDate) < new Date()
    }))
  ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  
  sendSuccessResponse(res, timeline, 'Project timeline overview retrieved successfully');
}));

export default router;