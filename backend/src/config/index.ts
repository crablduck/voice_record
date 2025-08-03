import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

// 验证必需的环境变量
const requiredEnvVars = [
  'DATABASE_URL',
  'JWT_SECRET'
];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

export const config = {
  // 服务器配置
  port: parseInt(process.env.PORT || '3001', 10),
  env: process.env.NODE_ENV || 'development',
  
  // API配置
  api: {
    prefix: process.env.API_PREFIX || '/api/v1'
  },
  
  // 数据库配置
  database: {
    url: process.env.DATABASE_URL!
  },
  
  // JWT配置
  jwt: {
    secret: process.env.JWT_SECRET!,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d'
  },
  
  // 文件上传配置
  upload: {
    dir: process.env.UPLOAD_DIR || './uploads',
    directory: process.env.UPLOAD_DIR || './uploads',
    maxFileSize: parseFileSize(process.env.MAX_FILE_SIZE || '100MB'),
    allowedAudioFormats: (process.env.ALLOWED_AUDIO_FORMATS || 'mp3,wav,m4a,aac,flac').split(','),
    tempDir: path.join(process.env.UPLOAD_DIR || './uploads', 'temp'),
    recordingsDir: path.join(process.env.UPLOAD_DIR || './uploads', 'recordings'),
    avatarsDir: path.join(process.env.UPLOAD_DIR || './uploads', 'avatars'),
    cleanupAge: parseInt(process.env.CLEANUP_OLD_FILES_DAYS || '30', 10) * 24 * 60 * 60 * 1000
  },
  
  // AI服务配置
  ai: {
    whisper: {
      endpoint: process.env.WHISPER_ENDPOINT || 'http://localhost:9000/v1/audio/transcriptions',
      model: process.env.WHISPER_MODEL || 'whisper-1',
      apiKey: process.env.WHISPER_API_KEY
    },
    ollama: {
      endpoint: process.env.OLLAMA_ENDPOINT || 'http://localhost:11434/api/generate',
      model: process.env.OLLAMA_MODEL || 'llama2',
      apiKey: process.env.OLLAMA_API_KEY
    },
    timeout: 300000 // 5分钟超时
  },
  
  // Redis配置
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD
  },
  
  // 邮件配置
  email: {
    smtp: {
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  },
  
  // 日志配置
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || './logs/app.log'
  },
  
  // CORS配置
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173'
  },
  
  // 速率限制配置
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15分钟
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10)
  },
  
  // WebSocket配置
  websocket: {
    corsOrigin: process.env.WS_CORS_ORIGIN || 'http://localhost:5173'
  },
  
  // 文件清理配置
  cleanup: {
    tempFilesInterval: process.env.CLEANUP_TEMP_FILES_INTERVAL || '24h',
    oldFilesDays: parseInt(process.env.CLEANUP_OLD_FILES_DAYS || '30', 10)
  },
  
  // 安全配置
  security: {
    bcryptRounds: 12,
    maxLoginAttempts: 5,
    lockoutDuration: 15 * 60 * 1000 // 15分钟
  }
};

// 解析文件大小字符串（如 "100MB"）
function parseFileSize(sizeStr: string): number {
  const units: { [key: string]: number } = {
    'B': 1,
    'KB': 1024,
    'MB': 1024 * 1024,
    'GB': 1024 * 1024 * 1024
  };
  
  const match = sizeStr.match(/^(\d+)\s*(B|KB|MB|GB)$/i);
  if (!match) {
    throw new Error(`Invalid file size format: ${sizeStr}`);
  }
  
  const [, size, unit] = match;
  return parseInt(size, 10) * units[unit.toUpperCase()];
}

// 验证配置
export function validateConfig() {
  // 验证端口
  if (config.port < 1 || config.port > 65535) {
    throw new Error('Invalid port number');
  }
  
  // 验证JWT密钥长度
  if (config.jwt.secret.length < 32) {
    console.warn('JWT secret should be at least 32 characters long for security');
  }
  
  // 验证上传目录
  const fs = require('fs');
  if (!fs.existsSync(config.upload.dir)) {
    fs.mkdirSync(config.upload.dir, { recursive: true });
  }
  
  // 创建必要的子目录
  [config.upload.tempDir, config.upload.recordingsDir, config.upload.avatarsDir].forEach(dir => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
  
  console.log('✅ Configuration validated successfully');
}

// 开发环境下的配置检查
if (config.env === 'development') {
  console.log('🔧 Development mode configuration:');
  console.log(`   Port: ${config.port}`);
  console.log(`   Database: ${config.database.url.replace(/\/\/.*@/, '//***:***@')}`);
  console.log(`   Upload dir: ${config.upload.dir}`);
  console.log(`   CORS origin: ${config.cors.origin}`);
  console.log(`   AI Whisper: ${config.ai.whisper.endpoint}`);
  console.log(`   AI Ollama: ${config.ai.ollama.endpoint}`);
}