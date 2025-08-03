const express = require('express');
const cors = require('cors');
const http = require('http');
const socketIo = require('socket.io');
const fs = require('fs-extra');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3001;

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// 确保录音目录存在
const recordingsDir = path.join(__dirname, 'recordings');
fs.ensureDirSync(recordingsDir);

// 存储活跃的录音会话
const activeSessions = new Map();

// Socket.IO 连接处理
io.on('connection', (socket) => {
  console.log('客户端已连接:', socket.id);

  // 开始录音会话
  socket.on('start-recording', (data) => {
    const sessionId = data.sessionId || socket.id;
    console.log('开始录音会话:', sessionId);
    
    activeSessions.set(sessionId, {
      socketId: socket.id,
      startTime: new Date(),
      transcript: '',
      isRecording: true
    });
    
    socket.emit('recording-started', { sessionId });
  });

  // 接收音频数据
  socket.on('audio-data', (data) => {
    const { sessionId, audioBlob, audioData, transcript, isOffline } = data;
    const session = activeSessions.get(sessionId);
    
    if (session && session.isRecording) {
      console.log('接收到音频数据，会话:', sessionId, '离线模式:', isOffline);
      
      if (isOffline && audioData) {
        // 离线模式：保存音频数据
        console.log('保存离线音频数据');
        // 这里可以保存音频文件到磁盘
        // 实际应用中可以集成本地语音识别服务
      } else if (transcript) {
        // 在线模式：直接使用转录文本
        session.transcript += transcript + ' ';
        
        socket.emit('transcript-update', {
          sessionId,
          transcript: transcript,
          fullTranscript: session.transcript
        });
      } else {
        // 模拟转录（兼容旧版本）
        const mockTranscript = generateMockTranscript();
        session.transcript += mockTranscript + ' ';
        
        socket.emit('transcript-update', {
          sessionId,
          transcript: mockTranscript,
          fullTranscript: session.transcript
        });
      }
    }
  });

  // 停止录音
  socket.on('stop-recording', async (data) => {
    const sessionId = data.sessionId || socket.id;
    const session = activeSessions.get(sessionId);
    
    if (session) {
      session.isRecording = false;
      session.endTime = new Date();
      
      // 保存录音会话数据
      const sessionData = {
        sessionId,
        startTime: session.startTime,
        endTime: session.endTime,
        duration: session.endTime - session.startTime,
        transcript: session.transcript.trim()
      };
      
      // 保存到文件
      const filename = `recording_${sessionId}_${Date.now()}.json`;
      const filepath = path.join(recordingsDir, filename);
      
      try {
        await fs.writeJson(filepath, sessionData, { spaces: 2 });
        console.log('录音会话已保存:', filepath);
        
        socket.emit('recording-stopped', {
          sessionId,
          transcript: session.transcript.trim(),
          filename
        });
      } catch (error) {
        console.error('保存录音会话失败:', error);
        socket.emit('error', { message: '保存录音会话失败' });
      }
      
      activeSessions.delete(sessionId);
    }
  });

  // 客户端断开连接
  socket.on('disconnect', () => {
    console.log('客户端已断开连接:', socket.id);
    
    // 清理该客户端的会话
    for (const [sessionId, session] of activeSessions.entries()) {
      if (session.socketId === socket.id) {
        activeSessions.delete(sessionId);
        console.log('清理会话:', sessionId);
      }
    }
  });
});

// REST API 端点

// 获取录音历史
app.get('/api/recordings', async (req, res) => {
  try {
    const files = await fs.readdir(recordingsDir);
    const recordings = [];
    
    for (const file of files) {
      if (file.endsWith('.json')) {
        const filepath = path.join(recordingsDir, file);
        const data = await fs.readJson(filepath);
        recordings.push({
          filename: file,
          ...data
        });
      }
    }
    
    recordings.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
    res.json(recordings);
  } catch (error) {
    console.error('获取录音历史失败:', error);
    res.status(500).json({ error: '获取录音历史失败' });
  }
});

// 获取特定录音详情
app.get('/api/recordings/:filename', async (req, res) => {
  try {
    const { filename } = req.params;
    const filepath = path.join(recordingsDir, filename);
    
    if (await fs.pathExists(filepath)) {
      const data = await fs.readJson(filepath);
      res.json(data);
    } else {
      res.status(404).json({ error: '录音文件不存在' });
    }
  } catch (error) {
    console.error('获取录音详情失败:', error);
    res.status(500).json({ error: '获取录音详情失败' });
  }
});

// 删除录音
app.delete('/api/recordings/:filename', async (req, res) => {
  try {
    const { filename } = req.params;
    const filepath = path.join(recordingsDir, filename);
    
    if (await fs.pathExists(filepath)) {
      await fs.remove(filepath);
      res.json({ message: '录音已删除' });
    } else {
      res.status(404).json({ error: '录音文件不存在' });
    }
  } catch (error) {
    console.error('删除录音失败:', error);
    res.status(500).json({ error: '删除录音失败' });
  }
});

// 健康检查
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    activeSessions: activeSessions.size
  });
});

// 模拟转录文本生成（实际应用中需要集成真实的语音识别服务）
function generateMockTranscript() {
  const mockPhrases = [
    '今天我们讨论',
    '项目进展',
    '需要完成',
    '下一步计划',
    '团队协作',
    '技术方案',
    '时间安排',
    '资源分配'
  ];
  
  return mockPhrases[Math.floor(Math.random() * mockPhrases.length)];
}

// 启动服务器
server.listen(PORT, () => {
  console.log(`录音转文本服务已启动，端口: ${PORT}`);
  console.log(`WebSocket 服务地址: ws://localhost:${PORT}`);
  console.log(`API 服务地址: http://localhost:${PORT}`);
});

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('收到 SIGTERM 信号，正在关闭服务器...');
  server.close(() => {
    console.log('服务器已关闭');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('收到 SIGINT 信号，正在关闭服务器...');
  server.close(() => {
    console.log('服务器已关闭');
    process.exit(0);
  });
});