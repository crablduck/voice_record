#!/bin/bash

# Whisper 依赖安装脚本
# 适用于 macOS 系统

echo "🚀 开始安装 Whisper 依赖..."

# 检查是否安装了 Homebrew
if ! command -v brew &> /dev/null; then
    echo "❌ 未检测到 Homebrew，请先安装 Homebrew:"
    echo "   /bin/bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\""
    exit 1
fi

# 检查是否安装了 Python
if ! command -v python &> /dev/null && ! command -v python3 &> /dev/null; then
    echo "❌ 未检测到 Python，请先安装 Python 3.8-3.11"
    exit 1
fi

# 获取 Python 版本
PYTHON_CMD="python"
if command -v python3 &> /dev/null; then
    PYTHON_CMD="python3"
fi

PYTHON_VERSION=$($PYTHON_CMD --version 2>&1 | cut -d' ' -f2 | cut -d'.' -f1,2)
echo "📍 检测到 Python 版本: $PYTHON_VERSION"

# 检查 Python 版本是否兼容
if [[ "$PYTHON_VERSION" < "3.8" ]] || [[ "$PYTHON_VERSION" > "3.11" ]]; then
    echo "⚠️  警告: Whisper 推荐使用 Python 3.8-3.11，当前版本可能不兼容"
fi

# 安装 FFmpeg
echo "📦 安装 FFmpeg..."
if command -v ffmpeg &> /dev/null; then
    echo "✅ FFmpeg 已安装"
else
    echo "🔄 正在安装 FFmpeg..."
    HOMEBREW_NO_AUTO_UPDATE=1 brew install ffmpeg
    if [ $? -eq 0 ]; then
        echo "✅ FFmpeg 安装成功"
    else
        echo "❌ FFmpeg 安装失败"
        exit 1
    fi
fi

# 安装 OpenAI Whisper
echo "📦 安装 OpenAI Whisper..."
pip install -U openai-whisper
if [ $? -eq 0 ]; then
    echo "✅ OpenAI Whisper 安装成功"
else
    echo "❌ OpenAI Whisper 安装失败"
    exit 1
fi

# 测试安装
echo "🧪 测试 Whisper 安装..."
$PYTHON_CMD -c "import whisper; print('✅ Whisper 模块导入成功'); print('📋 可用模型:', whisper.available_models())"
if [ $? -eq 0 ]; then
    echo "🎉 所有依赖安装完成！"
    echo ""
    echo "📖 使用说明:"
    echo "   1. 启动服务器: npm start"
    echo "   2. 打开浏览器: http://localhost:3002"
    echo "   3. 上传音频文件或录制语音进行转录"
    echo ""
    echo "🔧 命令行使用:"
    echo "   python whisper_transcribe.py audio.wav --model base"
else
    echo "❌ Whisper 测试失败"
    exit 1
fi