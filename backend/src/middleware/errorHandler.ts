import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { config } from '@/config';

// 自定义错误类
export class AppError extends Error {
  public statusCode: number;
  public code: string;
  public isOperational: boolean;
  public details?: any;

  constructor(
    message: string,
    statusCode: number = 500,
    code: string = 'INTERNAL_ERROR',
    isOperational: boolean = true,
    details?: any
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.details = details;

    Error.captureStackTrace(this, this.constructor);
  }
}

// 验证错误类
export class ValidationError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, 'VALIDATION_ERROR', true, details);
  }
}

// 认证错误类
export class AuthenticationError extends AppError {
  constructor(message: string = 'Authentication failed') {
    super(message, 401, 'AUTHENTICATION_ERROR');
  }
}

// 授权错误类
export class AuthorizationError extends AppError {
  constructor(message: string = 'Access denied') {
    super(message, 403, 'AUTHORIZATION_ERROR');
  }
}

// 资源未找到错误类
export class NotFoundError extends AppError {
  constructor(resource: string = 'Resource') {
    super(`${resource} not found`, 404, 'NOT_FOUND');
  }
}

// 冲突错误类
export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 409, 'CONFLICT');
  }
}

// 速率限制错误类
export class RateLimitError extends AppError {
  constructor(message: string = 'Too many requests') {
    super(message, 429, 'RATE_LIMIT_EXCEEDED');
  }
}

// 文件处理错误类
export class FileError extends AppError {
  constructor(message: string, details?: any) {
    super(message, 400, 'FILE_ERROR', true, details);
  }
}

// AI服务错误类
export class AIServiceError extends AppError {
  constructor(message: string, service: string, details?: any) {
    super(message, 503, 'AI_SERVICE_ERROR', true, { service, ...details });
  }
}

// 处理Prisma错误
function handlePrismaError(error: Prisma.PrismaClientKnownRequestError): AppError {
  switch (error.code) {
    case 'P2002':
      // 唯一约束违反
      const field = error.meta?.target as string[];
      return new ConflictError(
        `Duplicate value for ${field?.join(', ') || 'field'}. This value already exists.`
      );
    
    case 'P2014':
      // 外键约束违反
      return new ValidationError(
        'Invalid reference. The referenced record does not exist.'
      );
    
    case 'P2003':
      // 外键约束失败
      return new ValidationError(
        'Foreign key constraint failed. Referenced record does not exist.'
      );
    
    case 'P2025':
      // 记录未找到
      return new NotFoundError('Record');
    
    case 'P2016':
      // 查询解释错误
      return new ValidationError('Query interpretation error. Please check your request.');
    
    case 'P2021':
      // 表不存在
      return new AppError('Database table does not exist', 500, 'DATABASE_ERROR');
    
    case 'P2022':
      // 列不存在
      return new AppError('Database column does not exist', 500, 'DATABASE_ERROR');
    
    default:
      return new AppError(
        'Database operation failed',
        500,
        'DATABASE_ERROR',
        true,
        { prismaCode: error.code, prismaMessage: error.message }
      );
  }
}

// 处理验证错误
function handleValidationError(error: any): AppError {
  if (error.isJoi) {
    // Joi验证错误
    const details = error.details.map((detail: any) => ({
      field: detail.path.join('.'),
      message: detail.message,
      value: detail.context?.value
    }));
    
    return new ValidationError('Validation failed', details);
  }
  
  return new ValidationError(error.message);
}

// 错误处理中间件
export const errorHandler = (
  error: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let appError: AppError;

  // 处理不同类型的错误
  if (error instanceof AppError) {
    appError = error;
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    appError = handlePrismaError(error);
  } else if (error instanceof Prisma.PrismaClientValidationError) {
    appError = new ValidationError('Invalid data provided to database');
  } else if (error instanceof Prisma.PrismaClientInitializationError) {
    appError = new AppError('Database connection failed', 503, 'DATABASE_CONNECTION_ERROR');
  } else if (error.name === 'ValidationError') {
    appError = handleValidationError(error);
  } else if (error.name === 'CastError') {
    appError = new ValidationError('Invalid ID format');
  } else if (error.name === 'JsonWebTokenError') {
    appError = new AuthenticationError('Invalid token');
  } else if (error.name === 'TokenExpiredError') {
    appError = new AuthenticationError('Token expired');
  } else if (error.name === 'MulterError') {
    // 文件上传错误
    if (error.message.includes('File too large')) {
      appError = new FileError('File size exceeds limit');
    } else if (error.message.includes('Unexpected field')) {
      appError = new FileError('Unexpected file field');
    } else {
      appError = new FileError('File upload error');
    }
  } else {
    // 未知错误
    appError = new AppError(
      config.env === 'production' ? 'Something went wrong' : error.message,
      500,
      'INTERNAL_ERROR',
      false
    );
  }

  // 记录错误
  const errorLog = {
    message: appError.message,
    statusCode: appError.statusCode,
    code: appError.code,
    stack: appError.stack,
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.id,
    timestamp: new Date().toISOString(),
    details: appError.details
  };

  if (appError.statusCode >= 500) {
    console.error('Server Error:', errorLog);
  } else if (appError.statusCode >= 400) {
    console.warn('Client Error:', errorLog);
  }

  // 构建响应
  const errorResponse: any = {
    error: appError.message,
    code: appError.code,
    statusCode: appError.statusCode,
    timestamp: new Date().toISOString()
  };

  // 在开发环境中包含更多错误信息
  if (config.env === 'development') {
    errorResponse.stack = appError.stack;
    errorResponse.details = appError.details;
  }

  // 包含验证错误的详细信息
  if (appError instanceof ValidationError && appError.details) {
    errorResponse.validationErrors = appError.details;
  }

  res.status(appError.statusCode).json(errorResponse);
};

// 404处理中间件
export const notFoundHandler = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const error = new NotFoundError(`Route ${req.originalUrl}`);
  next(error);
};

// 异步错误处理包装器
export const asyncHandler = (
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// 错误响应工具函数
export const sendErrorResponse = (
  res: Response,
  error: AppError | Error,
  statusCode: number = 500
): void => {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
      details: error.details
    });
  } else {
    res.status(statusCode).json({
      error: config.env === 'production' ? 'Internal server error' : error.message,
      code: 'INTERNAL_ERROR'
    });
  }
};

// 成功响应工具函数
export const sendSuccessResponse = (
  res: Response,
  data: any,
  message: string = 'Success',
  statusCode: number = 200
): void => {
  res.status(statusCode).json({
    success: true,
    message,
    data,
    timestamp: new Date().toISOString()
  });
};

// 分页响应工具函数
export const sendPaginatedResponse = (
  res: Response,
  data: any[],
  total: number,
  page: number,
  limit: number,
  message: string = 'Success'
): void => {
  const totalPages = Math.ceil(total / limit);
  
  res.json({
    success: true,
    message,
    data,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1
    },
    timestamp: new Date().toISOString()
  });
};