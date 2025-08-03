const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs-extra');
const { Server } = require('socket.io');
const http = require('http');
const { spawn } = require('child_process');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3002;

// Whisper 本地模型配置
const WHISPER_MODEL = process.env.WHISPER_MODEL || 'base';
const PYTHON_PATH = process.env.PYTHON_PATH || 'python3';
const DEFAULT_LANGUAGE = process.env.DEFAULT_LANGUAGE || 'zh';
const UPLOAD_DIR = process.env.UPLOAD_DIR || './uploads';
const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE) || 25000000;

console.log(`使用 Whisper 模型: ${WHISPER_MODEL}`);
console.log(`Python 路径: ${PYTHON_PATH}`);
console.log(`默认语言: ${DEFAULT_LANGUAGE}`);

// 中间件配置
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// 确保上传目录存在
fs.ensureDirSync(UPLOAD_DIR);

// 配置 multer 用于文件上传
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: MAX_FILE_SIZE
  },
  fileFilter: function (req, file, cb) {
    const allowedTypes = /\.(mp3|mp4|mpeg|mpga|m4a|wav|webm|flac)$/i;
    if (allowedTypes.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('不支持的音频格式'));
    }
  }
});

// 使用本地 Whisper 模型转录音频文件
async function transcribeAudio(filePath, language = DEFAULT_LANGUAGE, task = 'transcribe') {
  return new Promise((resolve) => {
    try {
      console.log(`开始转录文件: ${filePath}`);
      
      const scriptPath = path.join(__dirname, 'whisper_transcribe.py');
      const args = [
        scriptPath,
        filePath,
        '--model', WHISPER_MODEL,
        '--task', task
      ];
      
      if (language && language !== 'auto') {
        args.push('--language', language);
      }
      
      const pythonProcess = spawn(PYTHON_PATH, args);
      
      let stdout = '';
      let stderr = '';
      
      pythonProcess.stdout.on('data', (data) => {
        stdout += data.toString();
      });
      
      pythonProcess.stderr.on('data', (data) => {
        stderr += data.toString();
        console.log('Whisper 日志:', data.toString().trim());
      });
      
      pythonProcess.on('close', (code) => {
        if (code === 0) {
          try {
            const result = JSON.parse(stdout.trim());
            console.log('转录完成:', result.text);
            resolve({
              ...result,
              model: WHISPER_MODEL,
              offline: true
            });
          } catch (parseError) {
            console.error('解析转录结果失败:', parseError);
            resolve({
              success: false,
              error: '解析转录结果失败: ' + parseError.message
            });
          }
        } else {
          console.error('Python 脚本执行失败:', stderr);
          resolve({
            success: false,
            error: `转录失败 (退出码: ${code}): ${stderr}`
          });
        }
      });
      
      pythonProcess.on('error', (error) => {
        console.error('启动 Python 脚本失败:', error);
        resolve({
          success: false,
          error: '启动转录脚本失败: ' + error.message
        });
      });
      
    } catch (error) {
      console.error('转录过程出错:', error);
      resolve({
        success: false,
        error: '转录过程出错: ' + error.message
      });
    }
  });
}

// 获取可用的 Whisper 模型列表
function getAvailableModels() {
  return new Promise((resolve) => {
    const scriptPath = path.join(__dirname, 'whisper_transcribe.py');
    const pythonProcess = spawn(PYTHON_PATH, [scriptPath, '--list-models']);
    
    let stdout = '';
    let stderr = '';
    
    pythonProcess.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    
    pythonProcess.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    pythonProcess.on('close', (code) => {
      if (code === 0) {
        try {
          const models = JSON.parse(stdout.trim());
          resolve({ success: true, models });
        } catch (parseError) {
          resolve({ success: false, error: '解析模型列表失败' });
        }
      } else {
        resolve({ success: false, error: stderr });
      }
    });
    
    pythonProcess.on('error', (error) => {
      resolve({ success: false, error: error.message });
    });
  });
}

// API 路由

// 文件上传转录
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: '没有上传音频文件'
      });
    }
    
    const { language = DEFAULT_LANGUAGE, task = 'transcribe' } = req.body;
    const filePath = req.file.path;
    
    console.log(`收到转录请求: ${req.file.originalname}, 语言: ${language}, 任务: ${task}`);
    
    const result = await transcribeAudio(filePath, language, task);
    
    // 清理上传的文件
    try {
      await fs.remove(filePath);
    } catch (cleanupError) {
      console.warn('清理文件失败:', cleanupError);
    }
    
    res.json({
      ...result,
      filename: req.file.originalname,
      fileSize: req.file.size,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error('转录 API 错误:', error);
    res.status(500).json({
      success: false,
      error: '服务器内部错误: ' + error.message
    });
  }
});

// 获取可用模型
app.get('/api/models', async (req, res) => {
  try {
    const result = await getAvailableModels();
    res.json(result);
  } catch (error) {
    console.error('获取模型列表错误:', error);
    res.status(500).json({
      success: false,
      error: '获取模型列表失败: ' + error.message
    });
  }
});

// 获取服务器状态
app.get('/api/status', (req, res) => {
  res.json({
    success: true,
    status: 'running',
    model: WHISPER_MODEL,
    pythonPath: PYTHON_PATH,
    defaultLanguage: DEFAULT_LANGUAGE,
    maxFileSize: MAX_FILE_SIZE,
    offline: true,
    timestamp: new Date().toISOString()
  });
});

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Socket.IO 连接处理
io.on('connection', (socket) => {
  console.log('客户端已连接:', socket.id);
  
  // 实时转录 (模拟)
  socket.on('start-realtime-transcription', (data) => {
    console.log('开始实时转录:', data);
    socket.emit('transcription-started', {
      success: true,
      message: '实时转录已开始 (离线模式)',
      model: WHISPER_MODEL
    });
  });
  
  socket.on('audio-chunk', async (data) => {
    // 注意: 实时转录需要将音频块保存为临时文件
    // 这里提供一个简化的实现
    try {
      const tempFile = path.join(UPLOAD_DIR, `temp-${socket.id}-${Date.now()}.wav`);
      
      // 将音频数据写入临时文件
      await fs.writeFile(tempFile, Buffer.from(data.audio));
      
      // 转录音频
      const result = await transcribeAudio(tempFile, data.language || DEFAULT_LANGUAGE);
      
      // 发送转录结果
      socket.emit('transcription-result', {
        ...result,
        timestamp: new Date().toISOString(),
        chunkId: data.chunkId
      });
      
      // 清理临时文件
      try {
        await fs.remove(tempFile);
      } catch (cleanupError) {
        console.warn('清理临时文件失败:', cleanupError);
      }
      
    } catch (error) {
      console.error('实时转录错误:', error);
      socket.emit('transcription-error', {
        success: false,
        error: error.message,
        chunkId: data.chunkId
      });
    }
  });
  
  socket.on('stop-realtime-transcription', () => {
    console.log('停止实时转录:', socket.id);
    socket.emit('transcription-stopped', {
      success: true,
      message: '实时转录已停止'
    });
  });
  
  socket.on('disconnect', () => {
    console.log('客户端已断开连接:', socket.id);
  });
});

// 错误处理中间件
app.use((error, req, res, next) => {
  console.error('服务器错误:', error);
  res.status(500).json({
    success: false,
    error: '服务器内部错误'
  });
});

// 启动服务器
server.listen(PORT, () => {
  console.log(`\n🎤 Whisper 离线语音转文字服务已启动`);
  console.log(`📡 服务器地址: http://localhost:${PORT}`);
  console.log(`🤖 使用模型: ${WHISPER_MODEL}`);
  console.log(`🌍 默认语言: ${DEFAULT_LANGUAGE}`);
  console.log(`📁 上传目录: ${UPLOAD_DIR}`);
  console.log(`📏 最大文件大小: ${(MAX_FILE_SIZE / 1024 / 1024).toFixed(1)}MB`);
  console.log(`\n准备接收转录请求...\n`);
});

// 优雅关闭
process.on('SIGINT', () => {
  console.log('\n正在关闭服务器...');
  server.close(() => {
    console.log('服务器已关闭');
    process.exit(0);
  });
});

module.exports = app;