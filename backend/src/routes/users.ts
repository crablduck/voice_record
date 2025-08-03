import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, requireAdmin, checkResourceOwner } from '@/middleware/auth';


const router = Router();

// 验证模式
const createUserSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1, 'Name is required').max(100, 'Name too long'),
  role: z.enum(['USER', 'ADMIN']).default('USER')
});

const updateUserSchema = z.object({
  email: z.string().email('Invalid email format').optional(),
  name: z.string().min(1, 'Name is required').max(100, 'Name too long').optional(),
  role: z.enum(['USER', 'ADMIN']).optional(),
  isActive: z.boolean().optional()
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  search: z.string().optional(),
  role: z.enum(['USER', 'ADMIN']).optional(),
  isActive: z.string().transform(val => val === 'true' ? true : val === 'false' ? false : undefined).optional(),
  sortBy: z.enum(['name', 'email', 'createdAt']).default('createdAt').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc').optional()
});

// 获取用户列表（仅管理员）
router.get('/', authMiddleware, requireAdmin, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    role,
    isActive,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  
  // 构建查询条件
  const where: any = {};
  
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } }
    ];
  }
  
  if (role) {
    where.role = role;
  }
  
  if (isActive !== undefined) {
    where.isActive = isActive;
  }
  
  // 获取用户列表
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            ownedProjects: true,
            projectMembers: true,
            recordings: true,
            meetingMinutes: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.user.count({ where })
  ]);
  
  sendPaginatedResponse(res, users, total, page, limit, 'Users retrieved successfully');
}));

// 创建用户（仅管理员）
router.post('/', authMiddleware, requireAdmin, asyncHandler(async (req, res) => {
  const validatedData = createUserSchema.parse(req.body);
  const { email, password, name, role } = validatedData;
  
  // 检查用户是否已存在
  const existingUser = await prisma.user.findUnique({
    where: { email }
  });
  
  if (existingUser) {
    throw new ValidationError('User with this email already exists');
  }
  
  // 加密密码
  const hashedPassword = await bcrypt.hash(password, 12);
  
  // 创建用户
  const user = await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      name,
      role: role as 'USER' | 'ADMIN',
      isActive: true
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      createdAt: true
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'USER_CREATE',
      resource: 'User',
      resourceId: user.id,
      newData: JSON.stringify({ email, name, role, createdBy: req.user!.email }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User created by admin: ${email} (created by ${req.user!.email})`);
  
  sendSuccessResponse(res, user, 'User created successfully', 201);
}));

// 获取单个用户信息
router.get('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 检查权限：管理员可以查看所有用户，普通用户只能查看自己
  if (req.user!.role !== 'ADMIN' && req.user!.id !== id) {
    throw new ValidationError('Access denied');
  }
  
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      createdAt: true,
      _count: {
        select: {
          ownedProjects: true,
          projectMembers: true,
          recordings: true,
          meetingMinutes: true,
          requirements: true,
          comments: true
        }
      }
    }
  });
  
  if (!user) {
    throw new NotFoundError('User not found');
  }
  
  sendSuccessResponse(res, user, 'User information retrieved successfully');
}));

// 更新用户信息
router.put('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateUserSchema.parse(req.body);
  
  // 检查权限：管理员可以更新所有用户，普通用户只能更新自己（但不能更改角色和状态）
  if (req.user!.role !== 'ADMIN') {
    if (req.user!.id !== id) {
      throw new ValidationError('Access denied');
    }
    // 普通用户不能更改角色和状态
    delete validatedData.role;
    delete validatedData.isActive;
  }
  
  // 检查用户是否存在
  const existingUser = await prisma.user.findUnique({
    where: { id }
  });
  
  if (!existingUser) {
    throw new NotFoundError('User not found');
  }
  
  // 如果更新邮箱，检查是否已存在
  if (validatedData.email && validatedData.email !== existingUser.email) {
    const emailExists = await prisma.user.findFirst({
      where: {
        email: validatedData.email,
        id: { not: id }
      }
    });
    
    if (emailExists) {
      throw new ValidationError('Email already in use');
    }
  }
  
  // 更新用户
  const updatedUser = await prisma.user.update({
    where: { id },
    data: validatedData,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      createdAt: true
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'USER_UPDATE',
      resource: 'User',
      resourceId: id,
      newData: JSON.stringify({
        ...validatedData,
        updatedBy: req.user!.email,
        targetUser: existingUser.email
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User updated: ${updatedUser.email} (updated by ${req.user!.email})`);
  
  sendSuccessResponse(res, updatedUser, 'User updated successfully');
}));

// 删除用户（软删除，仅管理员）
router.delete('/:id', authMiddleware, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 不能删除自己
  if (req.user!.id === id) {
    throw new ValidationError('Cannot delete your own account');
  }
  
  // 检查用户是否存在
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true
    }
  });
  
  if (!user) {
    throw new NotFoundError('User not found');
  }
  
  // 软删除：设置为非活跃状态
  const deletedUser = await prisma.user.update({
    where: { id },
    data: { isActive: false },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'USER_DELETE',
      resource: 'User',
      resourceId: id,
      newData: JSON.stringify({
        deletedBy: req.user!.email,
        targetUser: user.email,
        targetUserName: user.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User deleted: ${user.email} (deleted by ${req.user!.email})`);
  
  sendSuccessResponse(res, deletedUser, 'User deleted successfully');
}));

// 恢复用户（仅管理员）
router.post('/:id/restore', authMiddleware, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 检查用户是否存在
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true
    }
  });
  
  if (!user) {
    throw new NotFoundError('User not found');
  }
  
  if (user.isActive) {
    throw new ValidationError('User is already active');
  }
  
  // 恢复用户
  const restoredUser = await prisma.user.update({
    where: { id },
    data: { isActive: true },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'USER_RESTORE',
      resource: 'User',
      resourceId: id,
      newData: JSON.stringify({
        restoredBy: req.user!.email,
        targetUser: user.email,
        targetUserName: user.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User restored: ${user.email} (restored by ${req.user!.email})`);
  
  sendSuccessResponse(res, restoredUser, 'User restored successfully');
}));

// 重置用户密码（仅管理员）
router.post('/:id/reset-password', authMiddleware, requireAdmin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const resetPasswordSchema = z.object({
    newPassword: z.string().min(6, 'Password must be at least 6 characters')
  });
  
  const { newPassword } = resetPasswordSchema.parse(req.body);
  
  // 检查用户是否存在
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true
    }
  });
  
  if (!user) {
    throw new NotFoundError('User not found');
  }
  
  // 加密新密码
  const hashedPassword = await bcrypt.hash(newPassword, 12);
  
  // 更新密码
  await prisma.user.update({
    where: { id },
    data: { password: hashedPassword }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'PASSWORD_RESET_BY_ADMIN',
      resource: 'User',
      resourceId: id,
      newData: JSON.stringify({
        resetBy: req.user!.email,
        targetUser: user.email,
        targetUserName: user.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Password reset by admin: ${user.email} (reset by ${req.user!.email})`);
  
  sendSuccessResponse(res, null, 'Password reset successfully');
}));

// 获取用户统计信息（仅管理员）
router.get('/stats/overview', authMiddleware, requireAdmin, asyncHandler(async (req, res) => {
  const [totalUsers, activeUsers, adminUsers, recentUsers] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { role: 'ADMIN' } }),
    prisma.user.count({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // 最近30天
        }
      }
    })
  ]);
  
  // 获取用户活动统计
  const userActivity = await prisma.user.findMany({
    where: {
      createdAt: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 最近7天
      }
    },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true
    },
    orderBy: { createdAt: 'desc' },
    take: 10
  });
  
  const stats = {
    totalUsers,
    activeUsers,
    inactiveUsers: totalUsers - activeUsers,
    adminUsers,
    regularUsers: totalUsers - adminUsers,
    recentUsers,
    recentActivity: userActivity
  };
  
  sendSuccessResponse(res, stats, 'User statistics retrieved successfully');
}));

// 获取用户的项目列表
router.get('/:id/projects', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 检查权限：管理员可以查看所有用户，普通用户只能查看自己
  if (req.user!.role !== 'ADMIN' && req.user!.id !== id) {
    throw new ValidationError('Access denied');
  }
  
  const queryParams = z.object({
    page: z.string().transform(val => parseInt(val) || 1).optional(),
    limit: z.string().transform(val => Math.min(parseInt(val) || 10, 50)).optional()
  }).parse(req.query);
  
  const { page = 1, limit = 10 } = queryParams;
  const skip = (page - 1) * limit;
  
  // 获取用户拥有的项目和参与的项目
  const [ownedProjects, memberProjects, ownedTotal, memberTotal] = await Promise.all([
    prisma.project.findMany({
      where: { ownerId: id },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            recordings: true,
            members: true
          }
        }
      },
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit
    }),
    prisma.project.findMany({
      where: {
        members: {
          some: { userId: id }
        },
        ownerId: { not: id }
      },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        members: {
          where: { userId: id },
          select: {
            role: true,
            joinedAt: true
          }
        },
        _count: {
          select: {
            recordings: true,
            members: true
          }
        }
      },
      orderBy: { updatedAt: 'desc' },
      skip,
      take: limit
    }),
    prisma.project.count({ where: { ownerId: id } }),
    prisma.project.count({
      where: {
        members: {
          some: { userId: id }
        },
        ownerId: { not: id }
      }
    })
  ]);
  
  const result = {
    ownedProjects: {
      data: ownedProjects,
      total: ownedTotal
    },
    memberProjects: {
      data: memberProjects.map(project => ({
        ...project,
        memberRole: project.members[0]?.role,
        joinedAt: project.members[0]?.joinedAt,
        members: undefined
      })),
      total: memberTotal
    }
  };
  
  sendSuccessResponse(res, result, 'User projects retrieved successfully');
}));

export default router;