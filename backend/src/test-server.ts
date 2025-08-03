import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import multer from 'multer';

// 加载环境变量
dotenv.config();

console.log('Starting minimal test server...');

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// 基础中间件
app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// 配置multer用于文件上传
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024 // 100MB
  }
});

// 健康检查端点
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// API路由
app.get('/api/v1/projects', (req, res) => {
  res.json({
    success: true,
    data: [
      {
        id: '1',
        name: '测试项目',
        description: '这是一个测试项目',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ]
  });
});

app.get('/api/v1/minutes', (req, res) => {
  res.json({
    success: true,
    data: []
  });
});

// 录音上传端点
app.post('/api/v1/recordings/upload', upload.single('audio'), (req, res) => {
  const recordingId = 'recording_' + Date.now();
  
  // 模拟录音上传成功
  res.json({
    success: true,
    data: {
      id: recordingId,
      title: req.body.title || '新录音',
      status: 'processing',
      createdAt: new Date().toISOString()
    }
  });
  
  // 模拟处理完成事件
  setTimeout(() => {
    io.emit('recording:progress', {
      recordingId,
      status: 'COMPLETED',
      progress: 100
    });
    
    // 模拟转录开始
    setTimeout(() => {
      io.emit('transcription:progress', {
        recordingId,
        status: 'PROCESSING',
        progress: 50,
        result: {
          text: '这是一个模拟的转录结果，用于测试录音功能是否正常工作。'
        }
      });
      
      // 模拟转录完成
      setTimeout(() => {
        io.emit('transcription:progress', {
          recordingId,
          status: 'COMPLETED',
          progress: 100,
          result: {
            text: '这是一个模拟的转录结果，用于测试录音功能是否正常工作。转录已完成，可以生成会议纪要了。'
          }
        });
      }, 3000);
    }, 2000);
  }, 1000);
});

// WebSocket连接处理
io.on('connection', (socket) => {
  console.log('WebSocket连接已建立:', socket.id);
  
  socket.on('disconnect', () => {
    console.log('WebSocket连接已断开:', socket.id);
  });
});

// 启动服务器
const PORT = 3001;
server.listen(PORT, () => {
  console.log(`🚀 Test server running on port ${PORT}`);
  console.log(`🏥 Health check: http://localhost:${PORT}/health`);
  console.log(`🔌 WebSocket server ready`);
});

export { app, server, io };