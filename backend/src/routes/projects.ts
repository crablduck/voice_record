import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess } from '@/middleware/auth';
import { ProjectStatus, ProjectMemberRole } from '@prisma/client';
import { getWebSocketService } from '@/services/websocket';

const router = Router();

// 验证模式
const createProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(200, 'Project name too long'),
  description: z.string().max(1000, 'Description too long').optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED', 'COMPLETED']).default('ACTIVE')
});

const updateProjectSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(200, 'Project name too long').optional(),
  description: z.string().max(1000, 'Description too long').optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED', 'COMPLETED']).optional()
});

const addMemberSchema = z.object({
  email: z.string().email('Invalid email format'),
  role: z.enum(['MEMBER', 'ADMIN']).default('MEMBER')
});

const updateMemberSchema = z.object({
  role: z.enum(['MEMBER', 'ADMIN'])
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  search: z.string().optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED', 'COMPLETED']).optional(),
  sortBy: z.enum(['name', 'createdAt', 'updatedAt']).default('updatedAt').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc').optional(),
  includeArchived: z.string().transform(val => val === 'true').optional()
});

// 获取用户的项目列表
router.get('/', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    status,
    sortBy = 'updatedAt',
    sortOrder = 'desc',
    includeArchived = false
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  const userId = req.user!.id;
  
  // 构建查询条件
  const where: any = {
    OR: [
      { ownerId: userId },
      { members: { some: { userId } } }
    ]
  };
  
  if (search) {
    where.AND = [
      where.OR ? { OR: where.OR } : {},
      {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } }
        ]
      }
    ];
    delete where.OR;
  }
  
  if (status) {
    where.status = status;
  } else if (!includeArchived) {
    where.status = { not: 'ARCHIVED' };
  }
  
  // 获取项目列表
  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where,
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        owner: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        members: {
          select: {
            userId: true,
            role: true,
            user: {
              select: {
                name: true,
                email: true
              }
            }
          }
        },
        _count: {
          select: {
            recordings: true,
            meetingMinutes: true,
            requirements: true,
            timelineEvents: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.project.count({ where })
  ]);
  
  // 添加用户在项目中的角色信息
  const projectsWithRole = projects.map(project => {
    const isOwner = project.owner.id === userId;
    const membership = project.members.find(member => member.userId === userId);
    
    return {
      ...project,
      userRole: isOwner ? 'OWNER' : membership?.role || 'MEMBER',
      isOwner
    };
  });
  
  sendPaginatedResponse(res, projectsWithRole, total, page, limit, 'Projects retrieved successfully');
}));

// 创建新项目
router.post('/', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = createProjectSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 创建项目
  const project = await prisma.project.create({
    data: {
      ...validatedData,
      ownerId: userId,
      status: validatedData.status as ProjectStatus
    },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      owner: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      _count: {
        select: {
          recordings: true,
          meetingMinutes: true,
          requirements: true,
          timelineEvents: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'PROJECT_CREATE',
      resource: 'Project',
      resourceId: project.id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Project created: ${project.name} by ${req.user!.email}`);
  
  sendSuccessResponse(res, {
    ...project,
    userRole: 'OWNER',
    isOwner: true
  }, 'Project created successfully', 201);
}));

// 获取单个项目详情
router.get('/:id', authMiddleware, checkProjectAccess('read'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const project = await prisma.project.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      owner: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      members: {
        select: {
          userId: true,
          role: true,
          joinedAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        },
        orderBy: { joinedAt: 'asc' }
      },
      recordings: {
        select: {
          id: true,
          title: true,
          status: true,
          duration: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' },
        take: 5
      },
      meetingMinutes: {
        select: {
          id: true,
          title: true,
          status: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' },
        take: 5
      },
      requirements: {
        select: {
          id: true,
          title: true,
          priority: true,
          status: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' },
        take: 5
      },
      _count: {
        select: {
          recordings: true,
          meetingMinutes: true,
          requirements: true,
          timelineEvents: true
        }
      }
    }
  });
  
  if (!project) {
    throw new NotFoundError('Project not found');
  }
  
  // 确定用户在项目中的角色
  const isOwner = project.owner.id === userId;
  const membership = project.members.find(member => member.userId === userId);
  
  const projectWithRole = {
    ...project,
    userRole: isOwner ? 'OWNER' : membership?.role || 'MEMBER',
    isOwner
  };
  
  sendSuccessResponse(res, projectWithRole, 'Project details retrieved successfully');
}));

// 更新项目信息
router.put('/:id', authMiddleware, checkProjectAccess('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateProjectSchema.parse(req.body);
  
  // 更新项目
  const updatedProject = await prisma.project.update({
    where: { id },
    data: {
      ...validatedData,
      status: validatedData.status as ProjectStatus | undefined
    },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      owner: {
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
      userId: req.user!.id,
      action: 'PROJECT_UPDATE',
      resource: 'Project',
      resourceId: id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(id, {
      type: 'project_updated',
      project: updatedProject,
      updatedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Project updated: ${updatedProject.name} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedProject, 'Project updated successfully');
}));

// 删除项目（软删除）
router.delete('/:id', authMiddleware, checkProjectAccess('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 获取项目信息
  const project = await prisma.project.findUnique({
    where: { id },
    select: { name: true, ownerId: true }
  });
  
  if (!project) {
    throw new NotFoundError('Project not found');
  }
  
  // 只有项目所有者可以删除项目
  if (project.ownerId !== req.user!.id) {
    throw new ValidationError('Only project owner can delete the project');
  }
  
  // 软删除：设置状态为ARCHIVED
  const deletedProject = await prisma.project.update({
    where: { id },
    data: { status: 'ARCHIVED' },
    select: {
      id: true,
      name: true,
      status: true
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'PROJECT_DELETE',
      resource: 'Project',
      resourceId: id,
      newData: JSON.stringify({ projectName: project.name }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Project deleted: ${project.name} by ${req.user!.email}`);
  
  sendSuccessResponse(res, deletedProject, 'Project deleted successfully');
}));

// 添加项目成员
router.post('/:id/members', authMiddleware, checkProjectAccess('admin'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = addMemberSchema.parse(req.body);
  const { email, role } = validatedData;
  
  // 查找要添加的用户
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true
    }
  });
  
  if (!user || !user.isActive) {
    throw new NotFoundError('User not found or inactive');
  }
  
  // 检查用户是否已经是项目成员
  const existingMember = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId: user.id,
        projectId: id
      }
    }
  });
  
  if (existingMember) {
    throw new ValidationError('User is already a member of this project');
  }
  
  // 检查用户是否是项目所有者
  const project = await prisma.project.findUnique({
    where: { id },
    select: { ownerId: true, name: true }
  });
  
  if (project?.ownerId === user.id) {
    throw new ValidationError('Project owner cannot be added as a member');
  }
  
  // 添加项目成员
  const member = await prisma.projectMember.create({
    data: {
      userId: user.id,
      projectId: id,
      role: role as ProjectMemberRole
    },
    select: {
      userId: true,
      role: true,
      joinedAt: true,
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
      userId: req.user!.id,
      action: 'PROJECT_MEMBER_ADD',
      resource: 'ProjectMember',
      resourceId: `${user.id}_${id}`,
      newData: JSON.stringify({
        projectName: project?.name,
        memberEmail: email,
        memberName: user.name,
        role
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(id, {
      type: 'member_added',
      member,
      addedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Member added to project: ${email} to ${project?.name} by ${req.user!.email}`);
  
  sendSuccessResponse(res, member, 'Member added successfully', 201);
}));

// 获取项目成员列表
router.get('/:id/members', authMiddleware, checkProjectAccess('read'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  const members = await prisma.projectMember.findMany({
    where: { projectId: id },
    select: {
      userId: true,
      role: true,
      joinedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    },
    orderBy: { joinedAt: 'asc' }
  });
  
  // 获取项目所有者信息
  const project = await prisma.project.findUnique({
    where: { id },
    select: {
      owner: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
  
  // 合并所有者和成员信息
  const allMembers = [
    {
      userId: project!.owner.id,
      role: 'OWNER',
      joinedAt: null,
      user: project!.owner
    },
    ...members
  ];
  
  sendSuccessResponse(res, allMembers, 'Project members retrieved successfully');
}));

// 更新项目成员角色
router.put('/:id/members/:userId', authMiddleware, checkProjectAccess('admin'), asyncHandler(async (req, res) => {
  const { id, userId } = req.params;
  const validatedData = updateMemberSchema.parse(req.body);
  const { role } = validatedData;
  
  // 检查成员是否存在
  const member = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId: id
      }
    },
    include: {
      user: {
        select: {
          name: true,
          email: true
        }
      }
    }
  });
  
  if (!member) {
    throw new NotFoundError('Member not found');
  }
  
  // 更新成员角色
  const updatedMember = await prisma.projectMember.update({
    where: {
      userId_projectId: {
        userId,
        projectId: id
      }
    },
    data: { role: role as ProjectMemberRole },
    select: {
      userId: true,
      role: true,
      joinedAt: true,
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
      userId: req.user!.id,
      action: 'PROJECT_MEMBER_UPDATE',
      resource: 'ProjectMember',
      resourceId: `${userId}_${id}`,
      newData: JSON.stringify({
        memberEmail: member.user.email,
        memberName: member.user.name,
        oldRole: member.role,
        newRole: role
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Member role updated: ${member.user.email} to ${role} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedMember, 'Member role updated successfully');
}));

// 移除项目成员
router.delete('/:id/members/:userId', authMiddleware, checkProjectAccess('admin'), asyncHandler(async (req, res) => {
  const { id, userId } = req.params;
  
  // 检查成员是否存在
  const member = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId: id
      }
    },
    include: {
      user: {
        select: {
          name: true,
          email: true
        }
      }
    }
  });
  
  if (!member) {
    throw new NotFoundError('Member not found');
  }
  
  // 移除成员
  await prisma.projectMember.delete({
    where: {
      userId_projectId: {
        userId,
        projectId: id
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'PROJECT_MEMBER_REMOVE',
      resource: 'ProjectMember',
      resourceId: `${userId}_${id}`,
      newData: JSON.stringify({
        memberEmail: member.user.email,
        memberName: member.user.name,
        role: member.role
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(id, {
      type: 'member_removed',
      member: {
        userId,
        user: member.user
      },
      removedBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Member removed from project: ${member.user.email} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Member removed successfully');
}));

// 离开项目（用户主动离开）
router.post('/:id/leave', authMiddleware, checkProjectAccess('read'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 检查用户是否是项目所有者
  const project = await prisma.project.findUnique({
    where: { id },
    select: { ownerId: true, name: true }
  });
  
  if (project?.ownerId === userId) {
    throw new ValidationError('Project owner cannot leave the project');
  }
  
  // 检查用户是否是项目成员
  const member = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId: id
      }
    }
  });
  
  if (!member) {
    throw new NotFoundError('You are not a member of this project');
  }
  
  // 移除成员
  await prisma.projectMember.delete({
    where: {
      userId_projectId: {
        userId,
        projectId: id
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'PROJECT_LEAVE',
      resource: 'ProjectMember',
      resourceId: `${userId}_${id}`,
      newData: JSON.stringify({
        projectName: project?.name,
        userEmail: req.user!.email,
        userName: req.user!.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User left project: ${req.user!.email} left ${project?.name}`);
  
  sendSuccessResponse(res, null, 'Left project successfully');
}));

export default router;