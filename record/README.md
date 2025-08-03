# 录音实时转文本模块

这是一个基于Web Speech API的离线录音实时转文本功能模块，支持多语言语音识别和实时转录。

## 功能特性

### 🎙️ 实时语音识别
- 基于浏览器原生Web Speech API
- 支持离线语音识别（无需网络连接）
- 实时转录，边说边显示文字
- 支持连续识别模式

### 🌐 多语言支持
- 中文（普通话）
- 英语（美式）
- 日语
- 韩语
- 可扩展更多语言

### 📡 WebSocket实时通信
- Socket.IO实现实时双向通信
- 录音会话管理
- 实时状态同步
- 自动重连机制

### 💾 数据持久化
- 录音会话自动保存
- JSON格式存储转录结果
- 录音历史查询
- 文件管理API

## 技术架构

### 前端技术
- **Web Speech API** - 浏览器原生语音识别
- **Socket.IO Client** - 实时通信
- **原生JavaScript** - 无框架依赖
- **响应式CSS** - 移动端适配

### 后端技术
- **Node.js** - 服务端运行环境
- **Express** - Web框架
- **Socket.IO** - WebSocket服务
- **fs-extra** - 文件系统操作

## 安装和运行

### 1. 安装依赖

```bash
cd record
npm install
```

### 2. 启动服务

```bash
npm start
```

服务将在以下端口启动：
- HTTP服务: `http://localhost:3001`
- WebSocket服务: `ws://localhost:3001`

### 3. 访问应用

打开浏览器访问: `http://localhost:3001`

## 使用说明

### 基本操作

1. **设置语言**: 在设置区域选择识别语言
2. **开始录音**: 点击"开始录音"按钮
3. **授权麦克风**: 浏览器会请求麦克风权限，请点击"允许"
4. **开始说话**: 系统会实时显示转录结果
5. **停止录音**: 点击"停止录音"按钮结束会话
6. **清空文本**: 点击"清空文本"按钮清除当前转录内容

### 高级功能

- **连续识别**: 开启后可以连续识别语音，无需重复点击开始
- **实时预览**: 显示临时识别结果和最终确认结果
- **会话管理**: 每次录音会话都会自动保存
- **错误处理**: 完善的错误提示和处理机制

## API接口

### REST API

#### 获取录音历史
```http
GET /api/recordings
```

响应示例：
```json
[
  {
    "filename": "recording_session_1234567890_1234567890.json",
    "sessionId": "session_1234567890",
    "startTime": "2024-01-01T10:00:00.000Z",
    "endTime": "2024-01-01T10:05:00.000Z",
    "duration": 300000,
    "transcript": "这是转录的文本内容..."
  }
]
```

#### 获取特定录音详情
```http
GET /api/recordings/:filename
```

#### 删除录音
```http
DELETE /api/recordings/:filename
```

#### 健康检查
```http
GET /health
```

### WebSocket事件

#### 客户端发送事件

- `start-recording` - 开始录音会话
- `audio-data` - 发送音频数据
- `stop-recording` - 停止录音会话

#### 服务端发送事件

- `recording-started` - 录音会话已启动
- `transcript-update` - 转录结果更新
- `recording-stopped` - 录音会话已结束
- `error` - 错误信息

## 浏览器兼容性

### 支持的浏览器
- ✅ Chrome 25+
- ✅ Edge 79+
- ✅ Safari 14.1+
- ✅ Firefox（部分支持）
- ❌ Internet Explorer

### 注意事项
- 需要HTTPS环境（生产环境）
- 需要用户授权麦克风权限
- 某些浏览器可能需要用户交互才能启动语音识别

## 配置选项

### 环境变量

```bash
# 服务端口
PORT=3001

# 录音文件保存目录
RECORDINGS_DIR=./recordings
```

### 语音识别配置

```javascript
// 在客户端可以调整的参数
recognition.continuous = true;      // 连续识别
recognition.interimResults = true;  // 显示临时结果
recognition.lang = 'zh-CN';         // 识别语言
recognition.maxAlternatives = 1;    // 最大候选结果数
```

## 开发指南

### 项目结构

```
record/
├── package.json          # 项目配置和依赖
├── index.js             # 主服务文件
├── public/              # 静态文件目录
│   └── index.html       # 客户端页面
├── recordings/          # 录音文件存储目录
└── README.md           # 说明文档
```

### 扩展开发

1. **添加新语言支持**
   - 在`index.html`中的`languageSelect`添加新选项
   - 确保浏览器支持该语言的语音识别

2. **集成真实语音识别服务**
   - 替换`generateMockTranscript()`函数
   - 集成Google Speech API、Azure Speech等服务

3. **添加音频录制功能**
   - 使用MediaRecorder API录制音频
   - 保存音频文件到服务器

4. **增强错误处理**
   - 添加更详细的错误分类
   - 实现自动重试机制

### 调试技巧

1. **查看控制台日志**
   ```javascript
   console.log('语音识别状态:', recognition.state);
   ```

2. **检查WebSocket连接**
   ```javascript
   console.log('Socket连接状态:', socket.connected);
   ```

3. **监控录音会话**
   ```bash
   # 查看录音文件
   ls -la recordings/
   ```

## 常见问题

### Q: 为什么无法启动语音识别？
A: 请检查：
- 浏览器是否支持Web Speech API
- 是否授权了麦克风权限
- 是否在HTTPS环境下运行（生产环境）

### Q: 识别准确率不高怎么办？
A: 建议：
- 在安静环境下使用
- 说话清晰，语速适中
- 选择正确的识别语言
- 使用质量较好的麦克风

### Q: 如何在生产环境部署？
A: 需要：
- 配置HTTPS证书
- 设置正确的CORS策略
- 配置反向代理（如Nginx）
- 监控服务状态

## 许可证

MIT License

## 贡献

欢迎提交Issue和Pull Request来改进这个模块。

---

**注意**: 这是一个演示版本，实际生产使用时建议集成专业的语音识别服务以获得更好的准确率和稳定性。