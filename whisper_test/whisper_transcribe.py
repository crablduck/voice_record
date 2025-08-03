#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Whisper 离线语音转文字脚本
使用本地 OpenAI Whisper 模型进行语音识别
支持官方推荐的transcribe()方法和底层API
"""

import whisper
import sys
import json
import os
import argparse
import numpy as np
from pathlib import Path
from dotenv import load_dotenv
import warnings

# 加载环境变量
load_dotenv()

# 忽略一些警告
warnings.filterwarnings("ignore", category=UserWarning)

def load_model(model_name=None):
    """
    加载 Whisper 模型
    
    Args:
        model_name (str): 模型名称 (tiny, base, small, medium, large, turbo)
                         如果为None，则从环境变量读取
    
    Returns:
        whisper.Whisper: 加载的模型
    """
    if model_name is None:
        model_name = os.getenv('WHISPER_MODEL', 'base')
    
    try:
        print(f"正在加载 Whisper 模型: {model_name}", file=sys.stderr)
        model = whisper.load_model(model_name)
        print(f"模型 {model_name} 加载成功", file=sys.stderr)
        print(f"模型设备: {model.device}", file=sys.stderr)
        return model
    except Exception as e:
        print(f"加载模型失败: {str(e)}", file=sys.stderr)
        return None

def validate_audio_file(audio_path):
    """
    验证音频文件格式和大小
    
    Args:
        audio_path (str): 音频文件路径
    
    Returns:
        tuple: (is_valid, error_message)
    """
    if not os.path.exists(audio_path):
        return False, f"音频文件不存在: {audio_path}"
    
    # 检查文件大小 (最大25MB)
    max_size = int(os.getenv('MAX_FILE_SIZE', 25000000))
    file_size = os.path.getsize(audio_path)
    if file_size > max_size:
        return False, f"文件过大: {file_size} bytes (最大: {max_size} bytes)"
    
    # 检查文件扩展名
    supported_formats = os.getenv('SUPPORTED_FORMATS', 'mp3,mp4,mpeg,mpga,m4a,wav,webm,flac').split(',')
    file_ext = Path(audio_path).suffix.lower().lstrip('.')
    if file_ext not in supported_formats:
        return False, f"不支持的音频格式: {file_ext} (支持: {', '.join(supported_formats)})"
    
    return True, None

def detect_language_advanced(model, audio_path):
    """
    使用底层API检测语言
    
    Args:
        model: Whisper 模型
        audio_path (str): 音频文件路径
    
    Returns:
        dict: 语言检测结果
    """
    try:
        # 加载音频并预处理
        audio = whisper.load_audio(audio_path)
        audio = whisper.pad_or_trim(audio)
        
        # 生成梅尔频谱图
        mel = whisper.log_mel_spectrogram(audio, n_mels=model.dims.n_mels).to(model.device)
        
        # 检测语言
        _, probs = model.detect_language(mel)
        detected_language = max(probs, key=probs.get)
        confidence = probs[detected_language]
        
        return {
            "detected_language": detected_language,
            "confidence": float(confidence),
            "all_probabilities": {lang: float(prob) for lang, prob in probs.items()}
        }
    except Exception as e:
        print(f"语言检测失败: {str(e)}", file=sys.stderr)
        return None

def transcribe_with_low_level_api(model, audio_path, language=None):
    """
    使用底层API进行转录
    
    Args:
        model: Whisper 模型
        audio_path (str): 音频文件路径
        language (str): 指定语言
    
    Returns:
        dict: 转录结果
    """
    try:
        # 加载音频并预处理
        audio = whisper.load_audio(audio_path)
        audio = whisper.pad_or_trim(audio)
        
        # 生成梅尔频谱图
        mel = whisper.log_mel_spectrogram(audio, n_mels=model.dims.n_mels).to(model.device)
        
        # 如果没有指定语言，先检测语言
        if not language:
            _, probs = model.detect_language(mel)
            language = max(probs, key=probs.get)
            print(f"检测到语言: {language} (置信度: {probs[language]:.3f})", file=sys.stderr)
        
        # 设置解码选项
        options = whisper.DecodingOptions(
            language=language,
            without_timestamps=False,
            fp16=False
        )
        
        # 解码音频
        result = whisper.decode(model, mel, options)
        
        return {
            "success": True,
            "text": result.text.strip(),
            "language": language,
            "no_speech_prob": float(result.no_speech_prob),
            "avg_logprob": float(result.avg_logprob),
            "compression_ratio": float(result.compression_ratio)
        }
    except Exception as e:
        print(f"底层API转录失败: {str(e)}", file=sys.stderr)
        return {
            "success": False,
            "error": str(e)
        }

def transcribe_audio(model, audio_path, language=None, task="transcribe", use_low_level=False):
    """
    转录音频文件 (支持官方推荐方法和底层API)
    
    Args:
        model: Whisper 模型
        audio_path (str): 音频文件路径
        language (str): 指定语言 (可选)
        task (str): 任务类型 (transcribe 或 translate)
        use_low_level (bool): 是否使用底层API
    
    Returns:
        dict: 转录结果
    """
    # 验证音频文件
    is_valid, error_msg = validate_audio_file(audio_path)
    if not is_valid:
        return {
            "success": False,
            "error": error_msg
        }
    
    try:
        print(f"开始转录音频文件: {audio_path}", file=sys.stderr)
        print(f"使用方法: {'底层API' if use_low_level else '标准API'}", file=sys.stderr)
        
        # 如果使用底层API
        if use_low_level:
            return transcribe_with_low_level_api(model, audio_path, language)
        
        # 使用标准API (官方推荐)
        options = {
            "task": task,
            "fp16": False,  # 使用 fp32 以提高兼容性
            "verbose": False,  # 减少输出
        }
        
        if language:
            options["language"] = language
        else:
            # 如果没有指定语言，使用环境变量默认值
            default_lang = os.getenv('DEFAULT_LANGUAGE')
            if default_lang and default_lang != 'auto':
                options["language"] = default_lang
        
        # 执行转录
        result = model.transcribe(audio_path, **options)
        
        print(f"转录完成", file=sys.stderr)
        
        # 语言检测结果
        language_info = None
        if not language:
            language_info = detect_language_advanced(model, audio_path)
        
        return {
            "success": True,
            "text": result["text"].strip(),
            "language": result.get("language", language or "auto"),
            "segments": result.get("segments", []),
            "task": task,
            "language_detection": language_info
        }
        
    except Exception as e:
        print(f"转录失败: {str(e)}", file=sys.stderr)
        return {
            "success": False,
            "error": str(e)
        }

def get_available_models():
    """
    获取可用的 Whisper 模型列表
    
    Returns:
        list: 可用模型列表
    """
    return [
        {"name": "tiny", "size": "39M", "vram": "~1GB", "speed": "~10x"},
        {"name": "base", "size": "74M", "vram": "~1GB", "speed": "~7x"},
        {"name": "small", "size": "244M", "vram": "~2GB", "speed": "~4x"},
        {"name": "medium", "size": "769M", "vram": "~5GB", "speed": "~2x"},
        {"name": "large", "size": "1550M", "vram": "~10GB", "speed": "1x"},
        {"name": "turbo", "size": "809M", "vram": "~6GB", "speed": "~8x"}
    ]

def main():
    parser = argparse.ArgumentParser(description="Whisper 离线语音转文字 (支持官方API和底层API)")
    parser.add_argument("audio_file", nargs="?", help="音频文件路径")
    parser.add_argument("--model", help="Whisper 模型 (tiny, base, small, medium, large, turbo)，默认从.env读取")
    parser.add_argument("--language", help="指定语言 (如: zh, en, ja, ko)，默认自动检测")
    parser.add_argument("--task", default="transcribe", choices=["transcribe", "translate"], help="任务类型")
    parser.add_argument("--low-level", action="store_true", help="使用底层API (提供更多技术细节)")
    parser.add_argument("--detect-language", action="store_true", help="仅检测语言")
    parser.add_argument("--list-models", action="store_true", help="列出可用模型")
    
    args = parser.parse_args()
    
    # 列出可用模型
    if args.list_models:
        models = get_available_models()
        print(json.dumps(models, ensure_ascii=False, indent=2))
        return
    
    # 如果不是列出模型，则音频文件是必需的
    if not args.audio_file:
        parser.error("音频文件路径是必需的 (除非使用 --list-models)")
        return
    
    # 加载模型
    model = load_model(args.model)
    if model is None:
        result = {
            "success": False,
            "error": f"无法加载模型: {args.model or os.getenv('WHISPER_MODEL', 'base')}"
        }
        print(json.dumps(result, ensure_ascii=False))
        return
    
    # 仅检测语言
    if args.detect_language:
        language_info = detect_language_advanced(model, args.audio_file)
        if language_info:
            result = {
                "success": True,
                "language_detection": language_info
            }
        else:
            result = {
                "success": False,
                "error": "语言检测失败"
            }
        print(json.dumps(result, ensure_ascii=False))
        return
    
    # 执行转录
    result = transcribe_audio(
        model, 
        args.audio_file, 
        args.language, 
        args.task,
        use_low_level=args.low_level
    )
    
    # 输出结果 (JSON 格式)
    print(json.dumps(result, ensure_ascii=False))

if __name__ == "__main__":
    main()