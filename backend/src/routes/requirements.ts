import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess, checkResourceOwner } from '@/middleware/auth';
import { getWebSocketService } from '@/services/websocket';
import { RequirementPriority, RequirementStatus } from '@prisma/client';

const router = Router();

// 验证模式
const createRequirementSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long'),
  description: z.string().max(2000, 'Description too long').optional(),
  projectId: z.string().uuid('Invalid project ID'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('PENDING'),
  dueDate: z.string().datetime().optional(),
  tags: z.array(z.string()).optional(),
  assigneeId: z.string().uuid().optional(),
  estimatedHours: z.number().min(0).optional(),
  category: z.string().max(100).optional()
});

const updateRequirementSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long').optional(),
  description: z.string().max(2000, 'Description too long').optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  dueDate: z.string().datetime().optional(),
  tags: z.array(z.string()).optional(),
  assigneeId: z.string().uuid().optional(),
  estimatedHours: z.number().min(0).optional(),
  actualHours: z.number().min(0).optional(),
  category: z.string().max(100).optional()
});

const createChangeSchema = z.object({
  changeType: z.enum(['CREATED', 'UPDATED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'ASSIGNED', 'COMPLETED']),
  description: z.string().min(1, 'Description is required').max(500, 'Description too long'),
  oldValue: z.string().optional(),
  newValue: z.string().optional(),
  reason: z.string().max(1000, 'Reason too long').optional()
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  search: z.string().optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  projectId: z.string().uuid().optional(),
  assigneeId: z.string().uuid().optional(),
  category: z.string().optional(),
  sortBy: z.enum(['title', 'createdAt', 'updatedAt', 'dueDate', 'priority']).default('createdAt').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc').optional(),
  tags: z.string().optional(),
  overdue: z.string().transform(val => val === 'true').optional()
});

// 获取需求列表
router.get('/', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    status,
    priority,
    projectId,
    assigneeId,
    category,
    sortBy = 'createdAt',
    sortOrder = 'desc',
    tags,
    overdue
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
  
  if (status) {
    where.status = status;
  }
  
  if (priority) {
    where.priority = priority;
  }
  
  if (projectId) {
    where.projectId = projectId;
  }
  
  if (assigneeId) {
    where.assigneeId = assigneeId;
  }
  
  if (category) {
    where.category = category;
  }
  
  if (tags) {
    const tagArray = tags.split(',').map(tag => tag.trim());
    where.tags = {
      hasSome: tagArray
    };
  }
  
  if (overdue) {
    where.dueDate = {
      lt: new Date()
    };
    where.status = {
      not: 'COMPLETED'
    };
  }
  
  // 获取需求列表
  const [requirements, total] = await Promise.all([
    prisma.requirement.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        priority: true,
        status: true,
        dueDate: true,
        tags: true,
        category: true,
        estimatedHours: true,
        actualHours: true,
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
            changes: true,
            comments: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.requirement.count({ where })
  ]);
  
  // 添加逾期标识
  const requirementsWithOverdue = requirements.map(req => ({
    ...req,
    isOverdue: req.dueDate && req.status !== 'COMPLETED' && new Date(req.dueDate) < new Date()
  }));
  
  sendPaginatedResponse(res, requirementsWithOverdue, total, page, limit, 'Requirements retrieved successfully');
}));

// 创建需求
router.post('/', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = createRequirementSchema.parse(req.body);
  const { title, description, projectId, priority, status, dueDate, tags, assigneeId, estimatedHours, category } = validatedData;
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
  
  // 如果指定了负责人，验证其是否是项目成员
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
  
  // 创建需求
  const requirement = await prisma.requirement.create({
    data: {
      title,
      description: description || '',
      projectId,
      userId,
      priority: priority as RequirementPriority,
      status: status as RequirementStatus,
      dueDate: dueDate ? new Date(dueDate) : null,
      tags: tags || [],
      assigneeId,
      estimatedHours,
      category
    },
    select: {
      id: true,
      title: true,
      description: true,
      priority: true,
      status: true,
      dueDate: true,
      tags: true,
      category: true,
      estimatedHours: true,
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
      }
    }
  });
  
  // 创建变更记录
  await prisma.requirementChange.create({
    data: {
      requirementId: requirement.id,
      userId,
      changeType: 'CREATED',
      description: 'Requirement created',
      newValue: JSON.stringify({
        title,
        priority,
        status,
        assigneeId
      })
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'REQUIREMENT_CREATE',
      resource: 'Requirement',
      resourceId: requirement.id,
      newData: JSON.stringify({
        title,
        projectId,
        projectName: project.name,
        priority,
        status
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(projectId, {
      type: 'requirement_created',
      requirement,
      createdBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Requirement created: ${title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, requirement, 'Requirement created successfully', 201);
}));

// 获取单个需求详情
router.get('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const requirement = await prisma.requirement.findFirst({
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
      priority: true,
      status: true,
      dueDate: true,
      tags: true,
      category: true,
      estimatedHours: true,
      actualHours: true,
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
      changes: {
        select: {
          id: true,
          changeType: true,
          description: true,
          oldValue: true,
          newValue: true,
          reason: true,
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
  
  if (!requirement) {
    throw new NotFoundError('Requirement not found');
  }
  
  // 添加逾期标识
  const requirementWithOverdue = {
    ...requirement,
    isOverdue: requirement.dueDate && requirement.status !== 'COMPLETED' && new Date(requirement.dueDate) < new Date()
  };
  
  sendSuccessResponse(res, requirementWithOverdue, 'Requirement details retrieved successfully');
}));

// 更新需求
router.put('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateRequirementSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 验证访问权限
  const existingRequirement = await prisma.requirement.findFirst({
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
      priority: true,
      status: true,
      assigneeId: true,
      projectId: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!existingRequirement) {
    throw new NotFoundError('Requirement not found or access denied');
  }
  
  // 如果指定了新的负责人，验证其是否是项目成员
  if (validatedData.assigneeId && validatedData.assigneeId !== existingRequirement.assigneeId) {
    const isProjectMember = await prisma.project.findFirst({
      where: {
        id: existingRequirement.projectId,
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
  
  // 更新需求
  const updatedRequirement = await prisma.requirement.update({
    where: { id },
    data: {
      ...validatedData,
      priority: validatedData.priority as RequirementPriority | undefined,
      status: validatedData.status as RequirementStatus | undefined,
      dueDate: validatedData.dueDate ? new Date(validatedData.dueDate) : undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      priority: true,
      status: true,
      dueDate: true,
      tags: true,
      category: true,
      estimatedHours: true,
      actualHours: true,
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
      }
    }
  });
  
  // 记录变更
  const changes = [];
  
  if (validatedData.status && validatedData.status !== existingRequirement.status) {
    changes.push({
      changeType: 'STATUS_CHANGED',
      description: `Status changed from ${existingRequirement.status} to ${validatedData.status}`,
      oldValue: existingRequirement.status,
      newValue: validatedData.status
    });
  }
  
  if (validatedData.priority && validatedData.priority !== existingRequirement.priority) {
    changes.push({
      changeType: 'PRIORITY_CHANGED',
      description: `Priority changed from ${existingRequirement.priority} to ${validatedData.priority}`,
      oldValue: existingRequirement.priority,
      newValue: validatedData.priority
    });
  }
  
  if (validatedData.assigneeId !== undefined && validatedData.assigneeId !== existingRequirement.assigneeId) {
    changes.push({
      changeType: 'ASSIGNED',
      description: validatedData.assigneeId ? 'Requirement assigned' : 'Assignment removed',
      oldValue: existingRequirement.assigneeId || '',
      newValue: validatedData.assigneeId || ''
    });
  }
  
  if (changes.length === 0) {
    changes.push({
      changeType: 'UPDATED',
      description: 'Requirement updated',
      oldValue: '',
      newValue: JSON.stringify(validatedData)
    });
  }
  
  // 创建变更记录
  for (const change of changes) {
    await prisma.requirementChange.create({
      data: {
        requirementId: id,
        userId,
        changeType: change.changeType as any,
        description: change.description,
        oldValue: change.oldValue,
        newValue: change.newValue
      }
    });
  }
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'REQUIREMENT_UPDATE',
      resource: 'Requirement',
      resourceId: id,
      newData: JSON.stringify({
        ...validatedData,
        changes: changes.map(c => c.description)
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(existingRequirement.projectId, {
      type: 'requirement_updated',
      requirement: updatedRequirement,
      changes: changes.map(c => c.description),
      updatedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Requirement updated: ${updatedRequirement.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedRequirement, 'Requirement updated successfully');
}));

// 删除需求
router.delete('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 验证访问权限（只有创建者或项目所有者可以删除）
  const requirement = await prisma.requirement.findFirst({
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
  
  if (!requirement) {
    throw new NotFoundError('Requirement not found or access denied');
  }
  
  // 删除相关数据
  await prisma.$transaction(async (tx) => {
    // 删除评论
    await tx.comment.deleteMany({
      where: { requirementId: id }
    });
    
    // 删除变更记录
    await tx.requirementChange.deleteMany({
      where: { requirementId: id }
    });
    
    // 删除需求
    await tx.requirement.delete({
      where: { id }
    });
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'REQUIREMENT_DELETE',
      resource: 'Requirement',
      resourceId: id,
      newData: JSON.stringify({
        title: requirement.title,
        projectName: requirement.project?.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Requirement deleted: ${requirement.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Requirement deleted successfully');
}));

// 添加需求变更记录
router.post('/:id/changes', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = createChangeSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 验证访问权限
  const requirement = await prisma.requirement.findFirst({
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
      projectId: true
    }
  });
  
  if (!requirement) {
    throw new NotFoundError('Requirement not found or access denied');
  }
  
  // 创建变更记录
  const change = await prisma.requirementChange.create({
    data: {
      requirementId: id,
      userId,
      changeType: validatedData.changeType as any,
      description: validatedData.description,
      oldValue: validatedData.oldValue,
      newValue: validatedData.newValue,
      reason: validatedData.reason
    },
    select: {
      id: true,
      changeType: true,
      description: true,
      oldValue: true,
      newValue: true,
      reason: true,
      createdAt: true,
      user: {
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
      action: 'REQUIREMENT_CHANGE_ADD',
      resource: 'RequirementChange',
      resourceId: change.id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Requirement change added: ${requirement.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, change, 'Requirement change added successfully', 201);
}));

// 获取需求变更历史
router.get('/:id/changes', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 验证访问权限
  const requirement = await prisma.requirement.findFirst({
    where: {
      id,
      project: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    },
    select: { id: true }
  });
  
  if (!requirement) {
    throw new NotFoundError('Requirement not found or access denied');
  }
  
  const changes = await prisma.requirementChange.findMany({
    where: { requirementId: id },
    select: {
      id: true,
      changeType: true,
      description: true,
      oldValue: true,
      newValue: true,
      reason: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  });
  
  sendSuccessResponse(res, changes, 'Requirement changes retrieved successfully');
}));

// 获取需求统计信息
router.get('/stats/overview', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { projectId } = req.query;
  
  // 构建基础查询条件
  const baseWhere: any = {
    project: {
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } }
      ]
    }
  };
  
  if (projectId) {
    baseWhere.projectId = projectId;
  }
  
  // 获取统计数据
  const [totalRequirements, statusStats, priorityStats, overdueCount, assignedToMe] = await Promise.all([
    prisma.requirement.count({ where: baseWhere }),
    prisma.requirement.groupBy({
      by: ['status'],
      where: baseWhere,
      _count: { status: true }
    }),
    prisma.requirement.groupBy({
      by: ['priority'],
      where: baseWhere,
      _count: { priority: true }
    }),
    prisma.requirement.count({
      where: {
        ...baseWhere,
        dueDate: { lt: new Date() },
        status: { not: 'COMPLETED' }
      }
    }),
    prisma.requirement.count({
      where: {
        ...baseWhere,
        assigneeId: userId
      }
    })
  ]);
  
  // 获取最近活动
  const recentChanges = await prisma.requirementChange.findMany({
    where: {
      requirement: baseWhere
    },
    select: {
      id: true,
      changeType: true,
      description: true,
      createdAt: true,
      user: {
        select: {
          name: true,
          email: true
        }
      },
      requirement: {
        select: {
          id: true,
          title: true
        }
      }
    },
    orderBy: { createdAt: 'desc' },
    take: 10
  });
  
  const stats = {
    totalRequirements,
    statusBreakdown: statusStats.reduce((acc, stat) => {
      acc[stat.status] = stat._count.status;
      return acc;
    }, {} as Record<string, number>),
    priorityBreakdown: priorityStats.reduce((acc, stat) => {
      acc[stat.priority] = stat._count.priority;
      return acc;
    }, {} as Record<string, number>),
    overdueCount,
    assignedToMe,
    recentChanges
  };
  
  sendSuccessResponse(res, stats, 'Requirement statistics retrieved successfully');
}));

export default router;