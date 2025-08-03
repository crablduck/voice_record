import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import path from 'path';

console.log('Starting server...');

// 导入配置和中间件
console.log('Importing config...');
import { config } from '@/config';
console.log('Config imported successfully');

console.log('Importing middleware...');
import { errorHandler, notFoundHandler } from '@/middleware/errorHandler';
import { authMiddleware } from '@/middleware/auth';
console.log('Middleware imported successfully');

console.log('Importing utils...');
import { prisma } from '@/utils/database';
console.log('Utils imported successfully');

// 导入路由
import authRoutes from '@/routes/auth';
import projectRoutes from '@/routes/projects';
import recordingRoutes from '@/routes/recordings';
import minutesRoutes from '@/routes/minutes';
import requirementRoutes from '@/routes/requirements';
import timelineRoutes from '@/routes/timeline';
import uploadRoutes from '@/routes/uploads';
import aiRoutes from '@/routes/ai';
import userRoutes from '@/routes/users';

// 导入WebSocket处理器
import { setupWebSocket } from '@/services/websocket';

// 加载环境变量
dotenv.config();

// 添加错误处理
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: config.cors.origin,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// 基础中间件
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
app.use(cors({
  origin: config.cors.origin,
  credentials: true
}));
app.use(compression());
app.use(morgan('combined', {
  stream: {
    write: (message: string) => console.log(message.trim())
  }
}));

// 速率限制
const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.maxRequests,
  message: {
    error: '请求过于频繁，请稍后再试',
    code: 'RATE_LIMIT_EXCEEDED'
  },
  standardHeaders: true,
  legacyHeaders: false
});
app.use(limiter);

// 解析请求体
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 静态文件服务
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// API路由
const apiPrefix = config.api.prefix;

// 公开路由（无需认证）
app.use(`${apiPrefix}/auth`, authRoutes);
app.use(`${apiPrefix}/upload`, uploadRoutes); // 文件上传可能需要特殊处理

// 需要认证的路由
app.use(`${apiPrefix}/users`, authMiddleware, userRoutes);
app.use(`${apiPrefix}/projects`, authMiddleware, projectRoutes);
app.use(`${apiPrefix}/recordings`, authMiddleware, recordingRoutes);
app.use(`${apiPrefix}/minutes`, authMiddleware, minutesRoutes);
app.use(`${apiPrefix}/requirements`, authMiddleware, requirementRoutes);
app.use(`${apiPrefix}/timeline`, authMiddleware, timelineRoutes);
app.use(`${apiPrefix}/ai`, authMiddleware, aiRoutes);

// 健康检查端点
app.get('/health', async (req, res) => {
  try {
    // 检查数据库连接
    await prisma.$queryRaw`SELECT 1`;
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      environment: config.env,
      database: 'connected'
    });
  } catch (error) {
    console.error('Health check failed:', error);
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Database connection failed'
    });
  }
});

// API信息端点
app.get(`${apiPrefix}/info`, (req, res) => {
  res.json({
    name: 'Recording Web API',
    version: process.env.npm_package_version || '1.0.0',
    description: '录音会议纪要工具后端API服务',
    environment: config.env,
    endpoints: {
      auth: `${apiPrefix}/auth`,
      projects: `${apiPrefix}/projects`,
      recordings: `${apiPrefix}/recordings`,
      minutes: `${apiPrefix}/minutes`,
      requirements: `${apiPrefix}/requirements`,
      timeline: `${apiPrefix}/timeline`,
      ai: `${apiPrefix}/ai`,
      upload: `${apiPrefix}/upload`
    }
  });
});

// 设置WebSocket
setupWebSocket(io);

// 错误处理中间件
app.use(notFoundHandler);
app.use(errorHandler);

// 优雅关闭处理
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully');
  
  server.close(() => {
    console.log('HTTP server closed');
  });
  
  await prisma.$disconnect();
  console.log('Database connection closed');
  
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down gracefully');
  
  server.close(() => {
    console.log('HTTP server closed');
  });
  
  await prisma.$disconnect();
  console.log('Database connection closed');
  
  process.exit(0);
});

// 未捕获异常处理
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// 启动服务器
const PORT = config.port;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📚 API documentation available at http://localhost:${PORT}${apiPrefix}/info`);
  console.log(`🏥 Health check available at http://localhost:${PORT}/health`);
  console.log(`🌍 Environment: ${config.env}`);
});

export { app, server, io };