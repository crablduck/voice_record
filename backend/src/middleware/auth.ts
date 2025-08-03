import { Request, Response, NextFunction } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { prisma } from '@/utils/database';
import { config } from '@/config';

// 扩展Request接口以包含用户信息
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        role: string;
      };
    }
  }
}

// JWT令牌接口
interface JWTPayload {
  userId: string;
  email: string;
  iat: number;
  exp: number;
}

// 认证中间件
export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // 从请求头获取token
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Access denied. No token provided.',
        code: 'NO_TOKEN'
      });
      return;
    }
    
    const token = authHeader.substring(7); // 移除 "Bearer " 前缀
    
    try {
      // 验证JWT令牌
      const decoded = jwt.verify(token, config.jwt.secret as string) as JWTPayload;
      
      // 从数据库获取用户信息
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
      
      if (!user) {
        res.status(401).json({
          error: 'Invalid token. User not found.',
          code: 'USER_NOT_FOUND'
        });
        return;
      }
      
      if (!user.isActive) {
        res.status(401).json({
          error: 'Account is deactivated.',
          code: 'ACCOUNT_DEACTIVATED'
        });
        return;
      }
      
      // 将用户信息添加到请求对象
      req.user = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      };
      
      next();
    } catch (jwtError) {
      if (jwtError instanceof jwt.TokenExpiredError) {
        res.status(401).json({
          error: 'Token expired.',
          code: 'TOKEN_EXPIRED'
        });
        return;
      }
      
      if (jwtError instanceof jwt.JsonWebTokenError) {
        res.status(401).json({
          error: 'Invalid token.',
          code: 'INVALID_TOKEN'
        });
        return;
      }
      
      throw jwtError;
    }
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({
      error: 'Internal server error during authentication.',
      code: 'AUTH_ERROR'
    });
  }
};

// 可选认证中间件（用户可能已登录也可能未登录）
export const optionalAuthMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      // 没有token，继续处理但不设置用户信息
      next();
      return;
    }
    
    const token = authHeader.substring(7);
    
    try {
      const decoded = jwt.verify(token, config.jwt.secret as string) as JWTPayload;
      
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
      
      if (user && user.isActive) {
        req.user = {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role
        };
      }
    } catch (jwtError) {
      // 忽略JWT错误，继续处理
      console.debug('Optional auth failed:', jwtError);
    }
    
    next();
  } catch (error) {
    console.error('Optional auth middleware error:', error);
    next(); // 继续处理，不阻塞请求
  }
};

// 角色检查中间件
export const requireRole = (roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: 'Authentication required.',
        code: 'AUTH_REQUIRED'
      });
      return;
    }
    
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: 'Insufficient permissions.',
        code: 'INSUFFICIENT_PERMISSIONS',
        required: roles,
        current: req.user.role
      });
      return;
    }
    
    next();
  };
};

// 管理员权限检查
export const requireAdmin = requireRole(['ADMIN']);

// 项目权限检查中间件
export const checkProjectAccess = (permission: 'read' | 'write' | 'admin') => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({
          error: 'Authentication required.',
          code: 'AUTH_REQUIRED'
        });
        return;
      }
      
      const projectId = req.params.projectId || req.body.projectId;
      
      if (!projectId) {
        res.status(400).json({
          error: 'Project ID is required.',
          code: 'PROJECT_ID_REQUIRED'
        });
        return;
      }
      
      // 检查用户是否是项目成员
      const projectMember = await prisma.projectMember.findUnique({
        where: {
          userId_projectId: {
            userId: req.user.id,
            projectId: projectId
          }
        },
        include: {
          project: {
            select: {
              ownerId: true
            }
          }
        }
      });
      
      // 检查是否是项目所有者
      const isOwner = projectMember?.project.ownerId === req.user.id;
      
      if (!projectMember && !isOwner) {
        res.status(403).json({
          error: 'Access denied. You are not a member of this project.',
          code: 'PROJECT_ACCESS_DENIED'
        });
        return;
      }
      
      // 检查具体权限
      if (permission === 'admin' && !isOwner && projectMember?.role !== 'ADMIN') {
        res.status(403).json({
          error: 'Admin access required.',
          code: 'ADMIN_ACCESS_REQUIRED'
        });
        return;
      }
      
      if (permission === 'write' && !isOwner && 
          projectMember?.role !== 'ADMIN' && projectMember?.role !== 'MEMBER') {
        res.status(403).json({
          error: 'Write access required.',
          code: 'WRITE_ACCESS_REQUIRED'
        });
        return;
      }
      
      next();
    } catch (error) {
      console.error('Project access check error:', error);
      res.status(500).json({
        error: 'Internal server error during permission check.',
        code: 'PERMISSION_CHECK_ERROR'
      });
    }
  };
};

// 资源所有者检查中间件
export const checkResourceOwner = (resourceType: 'recording' | 'minutes' | 'requirement') => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({
          error: 'Authentication required.',
          code: 'AUTH_REQUIRED'
        });
        return;
      }
      
      const resourceId = req.params.id;
      
      if (!resourceId) {
        res.status(400).json({
          error: 'Resource ID is required.',
          code: 'RESOURCE_ID_REQUIRED'
        });
        return;
      }
      
      let resource;
      
      switch (resourceType) {
        case 'recording':
          resource = await prisma.recording.findUnique({
            where: { id: resourceId },
            select: { userId: true }
          });
          break;
        case 'minutes':
          resource = await prisma.meetingMinutes.findUnique({
            where: { id: resourceId },
            select: { userId: true }
          });
          break;
        case 'requirement':
          resource = await prisma.requirement.findUnique({
            where: { id: resourceId },
            select: { userId: true }
          });
          break;
      }
      
      if (!resource) {
        res.status(404).json({
          error: `${resourceType} not found.`,
          code: 'RESOURCE_NOT_FOUND'
        });
        return;
      }
      
      if (resource.userId !== req.user.id && req.user.role !== 'ADMIN') {
        res.status(403).json({
          error: 'Access denied. You can only access your own resources.',
          code: 'RESOURCE_ACCESS_DENIED'
        });
        return;
      }
      
      next();
    } catch (error) {
      console.error('Resource owner check error:', error);
      res.status(500).json({
        error: 'Internal server error during ownership check.',
        code: 'OWNERSHIP_CHECK_ERROR'
      });
    }
  };
};

// 生成JWT令牌
export const generateToken = (userId: string, email: string): string => {
  const options: SignOptions = {
    expiresIn: config.jwt.expiresIn as any
  };
  return jwt.sign(
    { userId, email },
    config.jwt.secret as string,
    options
  );
};

// 生成刷新令牌
export const generateRefreshToken = (userId: string, email: string): string => {
  const options: SignOptions = {
    expiresIn: config.jwt.refreshExpiresIn as any
  };
  return jwt.sign(
    { userId, email, type: 'refresh' },
    config.jwt.secret as string,
    options
  );
};

// 验证刷新令牌
export const verifyRefreshToken = (token: string): JWTPayload | null => {
  try {
    const decoded = jwt.verify(token, config.jwt.secret as string) as JWTPayload & { type?: string };
    
    if (decoded.type !== 'refresh') {
      return null;
    }
    
    return decoded;
  } catch (error) {
    return null;
  }
};