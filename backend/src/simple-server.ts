import express from 'express';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import { createServer } from 'http';
import { Server } from 'socket.io';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

const app = express();
const server = createServer(app);
const prisma = new PrismaClient();

// WebSocket服务器配置
const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// 确保上传目录存在
const uploadsDir = path.join(__dirname, '../uploads');
const recordingsDir = path.join(uploadsDir, 'recordings');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
if (!fs.existsSync(recordingsDir)) {
  fs.mkdirSync(recordingsDir, { recursive: true });
}

// 配置multer用于文件上传
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, recordingsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 100 * 1024 * 1024 // 100MB限制
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /mp3|wav|m4a|aac|flac/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('只允许音频文件格式'));
    }
  }
});

// 初始化数据
async function initializeData() {
  try {
    // 创建默认用户
    const existingUser = await prisma.user.findFirst();
    if (!existingUser) {
      await prisma.user.create({
        data: {
          id: 'temp-user-id',
          email: 'demo@example.com',
          name: 'Demo User',
          password: 'temp-password',
          role: 'USER',
          isActive: true
        }
      });
      console.log('✅ Default user created');
    }
  } catch (error) {
    console.error('Error initializing data:', error);
  }
}

// 启动时初始化数据
initializeData();

// WebSocket连接处理
io.on('connection', (socket) => {
  console.log('WebSocket连接已建立:', socket.id);
  
  // 加入项目房间
  socket.on('join_project', (data) => {
    const { projectId } = data;
    socket.join(`project_${projectId}`);
    console.log(`Socket ${socket.id} 加入项目房间: project_${projectId}`);
  });
  
  // 录音开始
  socket.on('recording_start', (data) => {
    const { projectId, recordingId } = data;
    socket.to(`project_${projectId}`).emit('recording_progress', {
      recordingId,
      status: 'recording',
      message: '录音已开始'
    });
  });
  
  // 录音停止
  socket.on('recording_stop', (data) => {
    const { projectId, recordingId } = data;
    socket.to(`project_${projectId}`).emit('recording_progress', {
      recordingId,
      status: 'processing',
      message: '录音已停止，正在处理...'
    });
  });
  
  socket.on('disconnect', () => {
    console.log('WebSocket连接已断开:', socket.id);
  });
});

// 中间件
app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// 基础路由
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 项目API
app.get('/api/v1/projects', async (req, res) => {
  try {
    const projects = await prisma.project.findMany({
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          }
        },
        recordings: {
          select: {
            id: true,
            title: true,
            status: true,
            createdAt: true
          }
        }
      }
    });
    res.json(projects);
  } catch (error) {
    console.error('Error fetching projects:', error);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// 会议纪要API
app.get('/api/v1/minutes', async (req, res) => {
  try {
    const minutes = await prisma.meetingMinutes.findMany({
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        },
        recording: {
          select: {
            id: true,
            title: true
          }
        }
      },
      orderBy: {
        createdAt: 'desc'
      }
    });
    res.json(minutes);
  } catch (error) {
    console.error('Error fetching minutes:', error);
    res.status(500).json({ error: 'Failed to fetch meeting minutes' });
  }
});

// 创建项目
app.post('/api/v1/projects', async (req, res) => {
  try {
    const { name, description } = req.body;
    const project = await prisma.project.create({
      data: {
        name,
        description: description || '',
        status: 'ACTIVE',
        ownerId: 'temp-user-id'
      }
    });
    res.status(201).json(project);
  } catch (error) {
    console.error('Error creating project:', error);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// 创建会议纪要
app.post('/api/v1/minutes', async (req, res) => {
  try {
    const { title, content, projectId } = req.body;
    const minutes = await prisma.meetingMinutes.create({
      data: {
        title,
        content,
        projectId,
        status: 'DRAFT',
        userId: 'temp-user-id' // 临时用户ID
      }
    });
    res.status(201).json(minutes);
  } catch (error) {
    console.error('Error creating minutes:', error);
    res.status(500).json({ error: 'Failed to create meeting minutes' });
  }
});

// 更新会议纪要
app.put('/api/v1/minutes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { title, content, status } = req.body;
    const minutes = await prisma.meetingMinutes.update({
      where: { id },
      data: {
        title,
        content,
        status
      }
    });
    return res.json(minutes);
  } catch (error) {
    console.error('Error updating minutes:', error);
    return res.status(500).json({ error: 'Failed to update meeting minutes' });
  }
});

// 删除会议纪要
app.delete('/api/v1/minutes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.meetingMinutes.delete({
      where: { id }
    });
    return res.status(204).send();
  } catch (error) {
    console.error('Error deleting minutes:', error);
    return res.status(500).json({ error: 'Failed to delete meeting minutes' });
  }
});

// 录音API
app.get('/api/v1/recordings', async (req, res) => {
  try {
    const recordings = await prisma.recording.findMany({
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        },
        transcription: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    });
    return res.json(recordings);
  } catch (error) {
    console.error('Error fetching recordings:', error);
    return res.status(500).json({ error: 'Failed to fetch recordings' });
  }
});

// 上传录音文件
app.post('/api/v1/recordings/upload', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No audio file provided' });
    }

    const { title, projectId } = req.body;
    
    // 创建录音记录
    const recording = await prisma.recording.create({
      data: {
        title: title || `录音_${new Date().toLocaleString()}`,
        filePath: req.file.path,
        fileName: req.file.filename,
        fileSize: req.file.size,
        format: req.file.mimetype || 'audio/mpeg',
        duration: 0, // 实际应用中需要解析音频文件获取时长
        status: 'UPLOADED',
        projectId: projectId || null,
        userId: 'temp-user-id'
      }
    });

    // 模拟AI处理过程
    setTimeout(async () => {
      try {
        // 模拟转录
        const transcriptionText = `这是一段模拟的转录文本，来自文件: ${req.file?.originalname || 'unknown'}。\n\n在实际应用中，这里会调用Whisper API进行语音转录。转录内容会包含会议的详细讨论内容，包括参与者的发言、决策要点、行动项等重要信息。`;
        
        // 创建转录记录
        const transcription = await prisma.transcription.create({
          data: {
            recordingId: recording.id,
            text: transcriptionText,
            language: 'zh',
            confidence: 0.95
          }
        });

        // 更新录音状态
        await prisma.recording.update({
          where: { id: recording.id },
          data: { status: 'TRANSCRIBED' }
        });

        // 发送WebSocket通知
        io.emit('transcription_completed', {
          recordingId: recording.id,
          transcriptionId: transcription.id,
          message: '转录完成'
        });

        // 模拟生成会议纪要
        setTimeout(async () => {
          const minutesContent = `# 会议纪要\n\n**会议时间**: ${new Date().toLocaleString()}\n**录音文件**: ${req.file?.originalname || 'unknown'}\n\n## 会议内容摘要\n\n${transcriptionText}\n\n## 主要讨论点\n\n1. 项目进展情况回顾\n2. 当前面临的挑战和问题\n3. 下一步行动计划\n\n## 决策事项\n\n- 确定了项目的下一个里程碑\n- 分配了具体的任务责任人\n\n## 行动项\n\n- [ ] 完成技术方案设计\n- [ ] 准备下次会议材料\n- [ ] 跟进相关资源协调\n\n---\n\n*此会议纪要由AI自动生成，请核实内容准确性*`;
          
          const minutes = await prisma.meetingMinutes.create({
            data: {
              title: `${title || '录音会议'} - 会议纪要`,
              content: minutesContent,
              projectId: projectId || null,
              recordingId: recording.id,
              status: 'DRAFT',
              userId: 'temp-user-id'
            }
          });

          // 发送WebSocket通知
          io.emit('minutes_generated', {
            recordingId: recording.id,
            minutesId: minutes.id,
            message: '会议纪要生成完成'
          });

          console.log(`✅ 录音处理完成: ${recording.id}`);
        }, 3000);

      } catch (error) {
        console.error('Error processing recording:', error);
        await prisma.recording.update({
          where: { id: recording.id },
          data: { status: 'ERROR' }
        });
        
        io.emit('recording_error', {
          recordingId: recording.id,
          message: '录音处理失败'
        });
      }
    }, 2000);

    return res.status(201).json({
      ...recording,
      message: '录音上传成功，正在处理中...'
    });
  } catch (error) {
    console.error('Error uploading recording:', error);
    return res.status(500).json({ error: 'Failed to upload recording' });
  }
});

// 获取录音详情
app.get('/api/v1/recordings/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const recording = await prisma.recording.findUnique({
      where: { id },
      include: {
        project: {
          select: {
            id: true,
            name: true
          }
        },
        transcription: true,
        meetingMinutes: {
          select: {
            id: true,
            title: true,
            status: true,
            createdAt: true
          }
        }
      }
    });
    
    if (!recording) {
      return res.status(404).json({ error: 'Recording not found' });
    }
    
    return res.json(recording);
  } catch (error) {
    console.error('Error fetching recording:', error);
    return res.status(500).json({ error: 'Failed to fetch recording' });
  }
});

const PORT = 3001;
server.listen(PORT, () => {
  console.log(`🚀 Enhanced server running on port ${PORT}`);
  console.log(`🏥 Health check: http://localhost:${PORT}/health`);
  console.log(`📚 API base: http://localhost:${PORT}/api/v1`);
  console.log(`🔌 WebSocket server ready`);
  console.log(`📁 File uploads: http://localhost:${PORT}/uploads`);
});

export default app;