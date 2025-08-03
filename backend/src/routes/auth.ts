import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { config } from '@/config';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendErrorResponse, ValidationError, AuthenticationError } from '@/middleware/errorHandler';
import { authMiddleware, generateToken, generateRefreshToken, verifyRefreshToken } from '@/middleware/auth';

const router = Router();

// 辅助函数：生成访问令牌和刷新令牌
function generateTokens(userId: string, email: string) {
  const accessToken = generateToken(userId, email);
  const refreshToken = generateRefreshToken(userId, email);
  return { accessToken, refreshToken };
}

// 验证模式
const registerSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1, 'Name is required').max(100, 'Name too long'),
  role: z.enum(['USER', 'ADMIN']).optional().default('USER')
});

const loginSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(1, 'Password is required')
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required')
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters')
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Invalid email format')
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters')
});

// 用户注册
router.post('/register', asyncHandler(async (req, res) => {
  const validatedData = registerSchema.parse(req.body);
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
      role: role,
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
  
  // 生成令牌
  const { accessToken, refreshToken } = generateTokens(user.id, user.email);
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: 'USER_REGISTER',
      resource: 'User',
      resourceId: user.id,
      newData: JSON.stringify({ email, name, role }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User registered: ${email}`);
  
  sendSuccessResponse(res, {
    user,
    accessToken,
    refreshToken
  }, 'User registered successfully', 201);
}));

// 用户登录
router.post('/login', asyncHandler(async (req, res) => {
  const validatedData = loginSchema.parse(req.body);
  const { email, password } = validatedData;
  
  // 查找用户
  const user = await prisma.user.findUnique({
    where: { email }
  });
  
  if (!user || !user.isActive) {
    throw new AuthenticationError('Invalid credentials');
  }
  
  // 验证密码
  const isPasswordValid = await bcrypt.compare(password, user.password);
  
  if (!isPasswordValid) {
    // 记录失败的登录尝试
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOGIN_FAILED',
        resource: 'User',
        resourceId: user.id,
        newData: JSON.stringify({ email, reason: 'Invalid password' }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    throw new AuthenticationError('Invalid credentials');
  }
  
  // 生成令牌
  const { accessToken, refreshToken } = generateTokens(user.id, user.email);
  
  // 用户登录成功，无需更新lastLoginAt字段（该字段不存在）
  
  // 记录成功登录
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: 'LOGIN_SUCCESS',
      resource: 'User',
      resourceId: user.id,
      newData: JSON.stringify({ email }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User logged in: ${email}`);
  
  const userResponse = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt
  };
  
  sendSuccessResponse(res, {
    user: userResponse,
    accessToken,
    refreshToken
  }, 'Login successful');
}));

// 刷新令牌
router.post('/refresh', asyncHandler(async (req, res) => {
  const validatedData = refreshTokenSchema.parse(req.body);
  const { refreshToken } = validatedData;
  
  // 验证刷新令牌
  const decoded = verifyRefreshToken(refreshToken);
  
  if (!decoded) {
    throw new AuthenticationError('Invalid refresh token');
  }
  
  // 查找用户
  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true
    }
  });
  
  if (!user || !user.isActive) {
    throw new AuthenticationError('Invalid refresh token');
  }
  
  // 生成新的令牌
  const { accessToken, refreshToken: newRefreshToken } = generateTokens(user.id, user.email);
  
  logger.info(`Token refreshed for user: ${user.email}`);
  
  sendSuccessResponse(res, {
    user,
    accessToken,
    refreshToken: newRefreshToken
  }, 'Token refreshed successfully');
}));

// 获取当前用户信息
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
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
    }
  });
  
  if (!user) {
    throw new AuthenticationError('User not found');
  }
  
  sendSuccessResponse(res, user, 'User information retrieved successfully');
}));

// 更新用户信息
router.put('/me', authMiddleware, asyncHandler(async (req, res) => {
  const updateSchema = z.object({
    name: z.string().min(1, 'Name is required').max(100, 'Name too long').optional(),
    email: z.string().email('Invalid email format').optional()
  });
  
  const validatedData = updateSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 如果更新邮箱，检查是否已存在
  if (validatedData.email) {
    const existingUser = await prisma.user.findFirst({
      where: {
        email: validatedData.email,
        id: { not: userId }
      }
    });
    
    if (existingUser) {
      throw new ValidationError('Email already in use');
    }
  }
  
  // 更新用户信息
  const updatedUser = await prisma.user.update({
    where: { id: userId },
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
      userId,
      action: 'USER_UPDATE',
      resource: 'User',
      resourceId: userId,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User updated: ${updatedUser.email}`);
  
  sendSuccessResponse(res, updatedUser, 'User information updated successfully');
}));

// 修改密码
router.put('/change-password', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = changePasswordSchema.parse(req.body);
  const { currentPassword, newPassword } = validatedData;
  const userId = req.user!.id;
  
  // 获取当前用户
  const user = await prisma.user.findUnique({
    where: { id: userId }
  });
  
  if (!user) {
    throw new AuthenticationError('User not found');
  }
  
  // 验证当前密码
  const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
  
  if (!isCurrentPasswordValid) {
    throw new AuthenticationError('Current password is incorrect');
  }
  
  // 加密新密码
  const hashedNewPassword = await bcrypt.hash(newPassword, 12);
  
  // 更新密码
  await prisma.user.update({
    where: { id: userId },
    data: { password: hashedNewPassword }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'PASSWORD_CHANGE',
      resource: 'User',
      resourceId: userId,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Password changed for user: ${user.email}`);
  
  sendSuccessResponse(res, null, 'Password changed successfully');
}));

// 忘记密码
router.post('/forgot-password', asyncHandler(async (req, res) => {
  const validatedData = forgotPasswordSchema.parse(req.body);
  const { email } = validatedData;
  
  // 查找用户
  const user = await prisma.user.findUnique({
    where: { email }
  });
  
  if (!user || !user.isActive) {
    // 为了安全，即使用户不存在也返回成功消息
    sendSuccessResponse(res, null, 'If the email exists, a reset link has been sent');
    return;
  }
  
  // 生成重置令牌
  const resetToken = jwt.sign(
    { userId: user.id, type: 'password_reset' },
    config.jwt.secret,
    { expiresIn: '1h' }
  );
  
  // 这里应该发送邮件，暂时只记录日志
  logger.info(`Password reset requested for user: ${email}, token: ${resetToken}`);
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: 'PASSWORD_RESET_REQUEST',
      resource: 'User',
      resourceId: user.id,
      newData: JSON.stringify({ email }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  sendSuccessResponse(res, null, 'If the email exists, a reset link has been sent');
}));

// 重置密码
router.post('/reset-password', asyncHandler(async (req, res) => {
  const validatedData = resetPasswordSchema.parse(req.body);
  const { token, newPassword } = validatedData;
  
  try {
    // 验证重置令牌
    const decoded = jwt.verify(token, config.jwt.secret) as any;
    
    if (decoded.type !== 'password_reset') {
      throw new AuthenticationError('Invalid reset token');
    }
    
    // 查找用户
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId }
    });
    
    if (!user || !user.isActive) {
      throw new AuthenticationError('Invalid reset token');
    }
    
    // 加密新密码
    const hashedPassword = await bcrypt.hash(newPassword, 12);
    
    // 更新密码
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword }
    });
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'PASSWORD_RESET',
        resource: 'User',
        resourceId: user.id,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`Password reset completed for user: ${user.email}`);
    
    sendSuccessResponse(res, null, 'Password reset successfully');
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw new AuthenticationError('Invalid or expired reset token');
    }
    throw error;
  }
}));

// 登出
router.post('/logout', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'LOGOUT',
      resource: 'User',
      resourceId: userId,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`User logged out: ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Logged out successfully');
}));

// 验证令牌
router.post('/verify-token', asyncHandler(async (req, res) => {
  const tokenSchema = z.object({
    token: z.string().min(1, 'Token is required')
  });
  
  const { token } = tokenSchema.parse(req.body);
  
  try {
    const decoded = jwt.verify(token, config.jwt.secret) as any;
    
    // 查找用户
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true
      }
    });
    
    if (!user || !user.isActive) {
      throw new AuthenticationError('Invalid token');
    }
    
    sendSuccessResponse(res, {
      valid: true,
      user,
      expiresAt: new Date(decoded.exp * 1000)
    }, 'Token is valid');
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      sendSuccessResponse(res, { valid: false }, 'Token is invalid or expired');
    } else {
      throw error;
    }
  }
}));

export default router;