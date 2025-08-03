import winston from 'winston';
import path from 'path';
import fs from 'fs';
import { config } from '@/config';

// 确保日志目录存在
const logDir = path.dirname(config.logging.file);
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

// 自定义日志格式
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.prettyPrint()
);

// 控制台输出格式
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({
    format: 'HH:mm:ss'
  }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let log = `${timestamp} [${level}]: ${message}`;
    
    // 如果有额外的元数据，添加到日志中
    if (Object.keys(meta).length > 0) {
      log += ` ${JSON.stringify(meta, null, 2)}`;
    }
    
    return log;
  })
);

// 创建Winston logger实例
export const logger = winston.createLogger({
  level: config.logging.level,
  format: logFormat,
  defaultMeta: {
    service: 'recording-api',
    environment: config.env
  },
  transports: [
    // 错误日志文件
    new winston.transports.File({
      filename: path.join(logDir, 'error.log'),
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    }),
    
    // 所有日志文件
    new winston.transports.File({
      filename: config.logging.file,
      maxsize: 5242880, // 5MB
      maxFiles: 10,
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
      )
    })
  ],
  
  // 异常处理
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logDir, 'exceptions.log'),
      maxsize: 5242880,
      maxFiles: 3
    })
  ],
  
  // 拒绝处理
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logDir, 'rejections.log'),
      maxsize: 5242880,
      maxFiles: 3
    })
  ]
});

// 开发环境下添加控制台输出
if (config.env === 'development') {
  logger.add(new winston.transports.Console({
    format: consoleFormat
  }));
}

// 生产环境下的额外配置
if (config.env === 'production') {
  // 可以添加其他传输方式，如发送到日志服务
  // 例如：Elasticsearch, Loggly, Papertrail等
}

// 日志工具函数
export const loggerUtils = {
  // 记录API请求
  logRequest: (req: any, res: any, responseTime: number) => {
    const logData = {
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      responseTime: `${responseTime}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip || req.connection.remoteAddress,
      userId: req.user?.id
    };
    
    if (res.statusCode >= 400) {
      logger.warn('API Request Warning', logData);
    } else {
      logger.info('API Request', logData);
    }
  },
  
  // 记录数据库操作
  logDatabaseOperation: (operation: string, table: string, duration: number, success: boolean) => {
    const logData = {
      operation,
      table,
      duration: `${duration}ms`,
      success
    };
    
    if (success) {
      logger.debug('Database Operation', logData);
    } else {
      logger.error('Database Operation Failed', logData);
    }
  },
  
  // 记录AI服务调用
  logAIServiceCall: (service: string, operation: string, duration: number, success: boolean, error?: any) => {
    const logData = {
      service,
      operation,
      duration: `${duration}ms`,
      success,
      error: error?.message
    };
    
    if (success) {
      logger.info('AI Service Call', logData);
    } else {
      logger.error('AI Service Call Failed', logData);
    }
  },
  
  // 记录文件操作
  logFileOperation: (operation: string, filename: string, size?: number, success: boolean = true) => {
    const logData = {
      operation,
      filename,
      size: size ? `${size} bytes` : undefined,
      success
    };
    
    if (success) {
      logger.info('File Operation', logData);
    } else {
      logger.error('File Operation Failed', logData);
    }
  },
  
  // 记录用户操作
  logUserAction: (userId: string, action: string, resource: string, resourceId?: string) => {
    const logData = {
      userId,
      action,
      resource,
      resourceId,
      timestamp: new Date().toISOString()
    };
    
    logger.info('User Action', logData);
  },
  
  // 记录安全事件
  logSecurityEvent: (event: string, details: any, severity: 'low' | 'medium' | 'high' = 'medium') => {
    const logData = {
      event,
      severity,
      details,
      timestamp: new Date().toISOString()
    };
    
    if (severity === 'high') {
      logger.error('Security Event', logData);
    } else if (severity === 'medium') {
      logger.warn('Security Event', logData);
    } else {
      logger.info('Security Event', logData);
    }
  }
};

// 性能监控日志
export const performanceLogger = {
  // 记录函数执行时间
  time: (label: string) => {
    const start = Date.now();
    return {
      end: () => {
        const duration = Date.now() - start;
        logger.debug(`Performance: ${label}`, { duration: `${duration}ms` });
        return duration;
      }
    };
  },
  
  // 记录内存使用情况
  memory: () => {
    const memUsage = process.memoryUsage();
    const formatBytes = (bytes: number) => {
      return `${Math.round(bytes / 1024 / 1024 * 100) / 100} MB`;
    };
    
    logger.debug('Memory Usage', {
      rss: formatBytes(memUsage.rss),
      heapTotal: formatBytes(memUsage.heapTotal),
      heapUsed: formatBytes(memUsage.heapUsed),
      external: formatBytes(memUsage.external)
    });
  }
};

// 导出默认logger
export default logger;