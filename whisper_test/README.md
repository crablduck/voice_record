# Whisper 离线语音转文字服务

基于 OpenAI Whisper 本地模型的离线语音识别服务，支持文件上传转录和实时录音转录。

## 🌟 特性

- ✅ **完全离线** - 无需网络连接，保护隐私
- 🎯 **高精度识别** - 基于 OpenAI Whisper 模型
- 🌍 **多语言支持** - 支持中文、英文、日文、韩文等多种语言
- 📁 **文件上传** - 支持多种音频格式 (MP3, WAV, M4A, FLAC 等)
- 🎙️ **实时录音** - 浏览器内录音并实时转录
- ⚙️ **模型选择** - 支持多种 Whisper 模型 (tiny, base, small, medium, large, turbo)
- 🔄 **任务切换** - 支持转录和翻译两种模式
- 📱 **响应式设计** - 支持桌面和移动设备
- 🧠 **智能语言检测** - 自动检测音频语言并提供置信度
- 🔧 **双API支持** - 支持官方推荐API和底层API
- 📊 **详细分析** - 提供转录质量指标和技术细节
- 🎛️ **灵活配置** - 通过环境变量轻松配置模型和参数

## 📋 系统要求

### Python 环境
- Python 3.8 或更高版本
- pip 包管理器

### Node.js 环境
- Node.js 16 或更高版本
- npm 或 pnpm 包管理器

### 硬件要求
- **最低配置**: 4GB RAM (推荐使用 tiny 或 base 模型)
- **推荐配置**: 8GB+ RAM (可使用 small 或 medium 模型)
- **高性能配置**: 16GB+ RAM + GPU (可使用 large 模型)

## 🚀 快速开始

### 方法一：自动安装 (推荐 - macOS)

使用我们提供的自动安装脚本：

```bash
# 运行自动安装脚本
./install_dependencies.sh
```

这个脚本会自动：
- 检查系统环境
- 安装 FFmpeg (通过 Homebrew)
- 安装 OpenAI Whisper
- 验证安装是否成功

### 方法二：手动安装

#### 1. 安装 Python 依赖

首先安装 OpenAI Whisper 和相关依赖：

```bash
# 安装 Whisper
pip install -U openai-whisper

# 或者使用国内镜像加速
pip install -U openai-whisper -i https://pypi.tuna.tsinghua.edu.cn/simple/
```

#### 2. 安装 FFmpeg

Whisper 需要 FFmpeg 来处理音频文件：

**macOS:**
```bash
# 禁用自动更新以加快安装
HOMEBREW_NO_AUTO_UPDATE=1 brew install ffmpeg
```

**Ubuntu/Debian:**
```bash
sudo apt update && sudo apt install ffmpeg
```

**Windows:**
- 下载 FFmpeg: https://ffmpeg.org/download.html
- 解压并添加到系统 PATH

#### 3. 验证安装

```bash
# 测试 Whisper 是否正确安装
python -c "import whisper; print('Whisper 安装成功'); print('可用模型:', whisper.available_models())"

# 测试 FFmpeg 是否正确安装
ffmpeg -version
```

### 3. 安装 Node.js 依赖

```bash
# 安装项目依赖
npm install

# 或使用 pnpm
pnpm install
```

### 4. 配置环境变量

复制环境变量模板：
```bash
cp .env.example .env
```

编辑 `.env` 文件：
```env
# 服务器配置
PORT=3002

# 文件上传配置
MAX_FILE_SIZE=25000000
UPLOAD_DIR=./uploads

# Whisper本地模型配置
WHISPER_MODEL=base
PYTHON_PATH=python3

# 支持的音频格式
SUPPORTED_FORMATS=mp3,mp4,mpeg,mpga,m4a,wav,webm,flac

# 默认语言设置
DEFAULT_LANGUAGE=zh
```

### 5. 启动服务

```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

### 6. 访问应用

打开浏览器访问: http://localhost:3002

## 🎯 使用说明

### Web界面使用

#### 文件上传转录

1. 切换到 "📁 文件上传" 标签页
2. 拖拽音频文件到上传区域或点击选择文件
3. 选择语言和任务类型
4. 点击 "🎯 开始转录" 按钮
5. 等待转录完成，结果将显示在下方

#### 实时录音转录

1. 切换到 "🎙️ 实时录音" 标签页
2. 选择录音语言
3. 点击麦克风按钮开始录音
4. 再次点击停止录音并自动转录
5. 转录结果将显示在下方

#### 模型设置

1. 切换到 "⚙️ 模型设置" 标签页
2. 查看可用的 Whisper 模型
3. 点击模型卡片查看详细信息
4. 要切换模型，需要修改 `.env` 文件中的 `WHISPER_MODEL` 并重启服务

### 命令行使用 (Python脚本)

#### 基本转录

```bash
# 使用默认模型转录音频文件
python whisper_transcribe.py audio.mp3

# 指定语言
python whisper_transcribe.py audio.mp3 --language zh

# 指定模型
python whisper_transcribe.py audio.mp3 --model turbo

# 翻译为英文
python whisper_transcribe.py audio.mp3 --task translate
```

#### 高级功能

```bash
# 仅检测语言
python whisper_transcribe.py audio.mp3 --detect-language

# 使用底层API (提供更多技术细节)
python whisper_transcribe.py audio.mp3 --low-level

# 列出所有可用模型
python whisper_transcribe.py --list-models

# 查看帮助信息
python whisper_transcribe.py --help
```

#### 输出示例

**标准转录输出:**
```json
{
  "success": true,
  "text": "这是转录的文本内容",
  "language": "zh",
  "segments": [...],
  "task": "transcribe",
  "language_detection": {
    "detected_language": "zh",
    "confidence": 0.95,
    "all_probabilities": {...}
  }
}
```

**底层API输出:**
```json
{
  "success": true,
  "text": "这是转录的文本内容",
  "language": "zh",
  "no_speech_prob": 0.01,
  "avg_logprob": -0.25,
  "compression_ratio": 2.1
}
```

**语言检测输出:**
```json
{
  "success": true,
  "language_detection": {
    "detected_language": "zh",
    "confidence": 0.95,
    "all_probabilities": {
      "zh": 0.95,
      "en": 0.03,
      "ja": 0.01,
      "ko": 0.01
    }
  }
}
```

## 🔧 API 接口

### POST /api/transcribe

上传音频文件进行转录

**请求参数:**
- `audio` (file): 音频文件
- `language` (string): 语言代码 (zh, en, ja, ko, auto)
- `task` (string): 任务类型 (transcribe, translate)

**响应示例:**
```json
{
  "success": true,
  "text": "转录的文本内容",
  "language": "zh",
  "model": "base",
  "offline": true,
  "filename": "audio.mp3",
  "fileSize": 1024000,
  "timestamp": "2024-01-01T12:00:00.000Z"
}
```

### GET /api/models

获取可用的 Whisper 模型列表

**响应示例:**
```json
{
  "success": true,
  "models": [
    {
      "name": "tiny",
      "size": "39M",
      "vram": "~1GB",
      "speed": "~10x"
    },
    {
      "name": "base",
      "size": "74M",
      "vram": "~1GB",
      "speed": "~7x"
    }
  ]
}
```

### GET /api/status

获取服务器状态信息

**响应示例:**
```json
{
  "success": true,
  "status": "running",
  "model": "base",
  "pythonPath": "python3",
  "defaultLanguage": "zh",
  "maxFileSize": 25000000,
  "offline": true,
  "timestamp": "2024-01-01T12:00:00.000Z"
}
```

## 📊 Whisper 模型对比

| 模型 | 大小 | 显存需求 | 相对速度 | 适用场景 |
|------|------|----------|----------|----------|
| tiny | 39M | ~1GB | ~10x | 快速预览，资源受限 |
| base | 74M | ~1GB | ~7x | 日常使用，平衡性能 |
| small | 244M | ~2GB | ~4x | 较高精度需求 |
| medium | 769M | ~5GB | ~2x | 高精度，专业用途 |
| large | 1550M | ~10GB | 1x | 最高精度，服务器环境 |
| turbo | 809M | ~6GB | ~8x | 高速高精度 (推荐) |

## 🌍 支持的语言

- 🇨🇳 中文 (zh)
- 🇺🇸 英文 (en)
- 🇯🇵 日文 (ja)
- 🇰🇷 韩文 (ko)
- 🇫🇷 法文 (fr)
- 🇩🇪 德文 (de)
- 🇪🇸 西班牙文 (es)
- 🇷🇺 俄文 (ru)
- 🇮🇹 意大利文 (it)
- 🇵🇹 葡萄牙文 (pt)
- 🇳🇱 荷兰文 (nl)
- 🇹🇷 土耳其文 (tr)
- 🇵🇱 波兰文 (pl)
- 🇸🇪 瑞典文 (sv)
- 🇩🇰 丹麦文 (da)
- 🇳🇴 挪威文 (no)
- 🇫🇮 芬兰文 (fi)
- 🇭🇺 匈牙利文 (hu)
- 🇨🇿 捷克文 (cs)
- 🇸🇰 斯洛伐克文 (sk)
- 🇺🇦 乌克兰文 (uk)
- 🇧🇬 保加利亚文 (bg)
- 🇭🇷 克罗地亚文 (hr)
- 🇸🇮 斯洛文尼亚文 (sl)
- 🇱🇻 拉脱维亚文 (lv)
- 🇱🇹 立陶宛文 (lt)
- 🇪🇪 爱沙尼亚文 (et)
- 🇲🇹 马耳他文 (mt)
- 🇮🇸 冰岛文 (is)
- 🇲🇰 马其顿文 (mk)
- 🇷🇸 塞尔维亚文 (sr)
- 🇧🇦 波斯尼亚文 (bs)
- 🇦🇱 阿尔巴尼亚文 (sq)
- 🇬🇷 希腊文 (el)
- 🇮🇱 希伯来文 (he)
- 🇸🇦 阿拉伯文 (ar)
- 🇮🇷 波斯文 (fa)
- 🇮🇳 印地文 (hi)
- 🇹🇭 泰文 (th)
- 🇻🇳 越南文 (vi)
- 🇮🇩 印尼文 (id)
- 🇲🇾 马来文 (ms)
- 🇵🇭 菲律宾文 (tl)
- 🇲🇲 缅甸文 (my)
- 🇰🇭 高棉文 (km)
- 🇱🇦 老挝文 (lo)
- 🇱🇰 僧伽罗文 (si)
- 🇳🇵 尼泊尔文 (ne)
- 🇧🇩 孟加拉文 (bn)
- 🇵🇰 乌尔都文 (ur)
- 🇦🇫 普什图文 (ps)
- 🇱🇰 泰米尔文 (ta)
- 🇮🇳 古吉拉特文 (gu)
- 🇮🇳 马拉地文 (mr)
- 🇮🇳 泰卢固文 (te)
- 🇮🇳 卡纳达文 (kn)
- 🇮🇳 马拉雅拉姆文 (ml)
- 🇮🇳 奥里亚文 (or)
- 🇮🇳 旁遮普文 (pa)
- 🇮🇳 阿萨姆文 (as)
- 🇧🇹 宗卡文 (dz)
- 🇲🇳 蒙古文 (mn)
- 🇰🇿 哈萨克文 (kk)
- 🇰🇬 吉尔吉斯文 (ky)
- 🇺🇿 乌兹别克文 (uz)
- 🇹🇯 塔吉克文 (tg)
- 🇹🇲 土库曼文 (tk)
- 🇦🇿 阿塞拜疆文 (az)
- 🇦🇲 亚美尼亚文 (hy)
- 🇬🇪 格鲁吉亚文 (ka)
- 🇪🇹 阿姆哈拉文 (am)
- 🇰🇪 斯瓦希里文 (sw)
- 🇿🇦 南非荷兰文 (af)
- 🇲🇬 马达加斯加文 (mg)
- 🇲🇺 毛里求斯克里奥尔文 (mfe)
- 🇭🇹 海地克里奥尔文 (ht)
- 🇵🇬 巴布亚皮钦文 (tpi)
- 🇫🇯 斐济文 (fj)
- 🇼🇸 萨摩亚文 (sm)
- 🇹🇴 汤加文 (to)
- 🇻🇺 比斯拉马文 (bi)
- 🇸🇧 所罗门群岛皮钦文 (pis)
- 🇳🇨 新喀里多尼亚文 (niu)
- 🇨🇰 库克群岛毛利文 (rar)
- 🇳🇿 毛利文 (mi)
- 🇦🇺 澳大利亚土著语 (yue)
- 🇨🇦 因纽特文 (iu)
- 🇬🇱 格陵兰文 (kl)
- 🇫🇴 法罗文 (fo)
- 🇮🇪 爱尔兰文 (ga)
- 🏴󠁧󠁢󠁳󠁣󠁴󠁿 苏格兰盖尔文 (gd)
- 🏴󠁧󠁢󠁷󠁬󠁳󠁿 威尔士文 (cy)
- 🇪🇸 巴斯克文 (eu)
- 🇪🇸 加泰罗尼亚文 (ca)
- 🇪🇸 加利西亚文 (gl)
- 🇫🇷 布列塔尼文 (br)
- 🇫🇷 科西嘉文 (co)
- 🇮🇹 撒丁文 (sc)
- 🇮🇹 西西里文 (scn)
- 🇷🇴 罗马尼亚文 (ro)
- 🇲🇩 摩尔多瓦文 (mo)
- 🇱🇺 卢森堡文 (lb)
- 🇨🇭 罗曼什文 (rm)
- 🇦🇩 加泰罗尼亚文 (ca)
- 🇸🇲 意大利文 (it)
- 🇻🇦 拉丁文 (la)
- 🇲🇹 马耳他文 (mt)

## 🛠️ 故障排除

### 常见问题

**1. Python 脚本执行失败**
```bash
# 检查 Python 版本
python3 --version

# 检查 Whisper 安装
python3 -c "import whisper; print('Whisper 已安装')"

# 重新安装 Whisper
pip uninstall openai-whisper
pip install openai-whisper
```

**2. FFmpeg 未找到**
```bash
# 检查 FFmpeg 安装
ffmpeg -version

# macOS 安装
brew install ffmpeg

# Ubuntu 安装
sudo apt install ffmpeg
```

**3. 模型下载失败**

Whisper 模型会在首次使用时自动下载，如果下载失败：

```bash
# 手动下载模型
python3 -c "import whisper; whisper.load_model('base')"

# 使用代理下载 (如果需要)
export https_proxy=http://127.0.0.1:7890
python3 -c "import whisper; whisper.load_model('base')"
```

**4. 内存不足**

如果遇到内存不足错误，尝试使用更小的模型：

```env
# 在 .env 文件中设置
WHISPER_MODEL=tiny
```

**5. 权限问题**

确保上传目录有写入权限：

```bash
mkdir -p uploads
chmod 755 uploads
```

### 性能优化

**1. 使用 GPU 加速 (可选)**

如果有 NVIDIA GPU，可以安装 CUDA 版本的 PyTorch：

```bash
# 安装 CUDA 版本的 PyTorch
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu118
```

**2. 调整模型选择**

根据硬件配置选择合适的模型：
- 4GB RAM: tiny, base
- 8GB RAM: small, medium
- 16GB+ RAM: large, turbo

**3. 文件格式优化**

推荐使用 WAV 或 FLAC 格式以获得最佳质量，避免使用过度压缩的 MP3 文件。

## 📝 开发说明

### 项目结构

```
whisper_test/
├── server.js              # Node.js 服务器
├── whisper_transcribe.py   # Python Whisper 脚本
├── package.json           # Node.js 依赖
├── .env.example          # 环境变量模板
├── public/               # 前端文件
│   └── index.html        # 主页面
├── uploads/              # 上传文件目录
└── README.md            # 说明文档
```

### 自定义开发

**添加新的语言支持:**

1. 在 `public/index.html` 中添加语言选项
2. 确保 Whisper 模型支持该语言
3. 测试转录效果

**添加新的音频格式:**

1. 在 `.env` 文件中更新 `SUPPORTED_FORMATS`
2. 在 `server.js` 中更新文件过滤器
3. 在 `whisper_transcribe.py` 中更新验证逻辑
4. 确保 FFmpeg 支持该格式

**自定义模型参数:**

修改 `whisper_transcribe.py` 中的转录参数：

```python
# 标准API参数
result = model.transcribe(
    audio_path,
    task=task,
    language=language,
    temperature=0.0,      # 调整温度参数
    beam_size=5,          # 调整束搜索大小
    best_of=5,           # 调整候选数量
    fp16=False,          # 使用 FP16 精度
    verbose=False        # 控制输出详细程度
)

# 底层API参数
options = whisper.DecodingOptions(
    language=language,
    without_timestamps=False,  # 包含时间戳
    fp16=False,               # 精度设置
    temperature=0.0,          # 温度参数
    beam_size=5,             # 束搜索大小
    best_of=5,               # 候选数量
    patience=1.0,            # 耐心参数
    length_penalty=1.0,      # 长度惩罚
    suppress_tokens="-1",    # 抑制标记
    initial_prompt=None,     # 初始提示
    condition_on_previous_text=True,  # 基于前文条件
    compression_ratio_threshold=2.4,  # 压缩比阈值
    logprob_threshold=-1.0,  # 对数概率阈值
    no_speech_threshold=0.6  # 无语音阈值
)
```

**扩展功能示例:**

```python
# 添加自定义预处理
def preprocess_audio(audio_path):
    """自定义音频预处理"""
    audio = whisper.load_audio(audio_path)
    # 添加降噪、音量标准化等处理
    return audio

# 添加后处理
def postprocess_text(text):
    """自定义文本后处理"""
    # 添加标点符号、格式化等处理
    return text.strip().capitalize()

# 批量处理
def batch_transcribe(audio_files, model_name="base"):
    """批量转录多个文件"""
    model = whisper.load_model(model_name)
    results = []
    for audio_file in audio_files:
        result = model.transcribe(audio_file)
        results.append({
            "file": audio_file,
            "text": result["text"],
            "language": result["language"]
        })
    return results
```

## 📄 许可证

MIT License

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📞 支持

如果遇到问题，请：

1. 查看本文档的故障排除部分
2. 检查 GitHub Issues
3. 提交新的 Issue 描述问题

---

**享受离线语音转文字的便利！** 🎉