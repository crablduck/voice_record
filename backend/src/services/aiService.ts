import axios, { AxiosResponse } from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { config } from '@/config';
import { logger, loggerUtils } from '@/utils/logger';
import { AIServiceError } from '@/middleware/errorHandler';

// AI服务接口定义
export interface TranscriptionRequest {
  audioFile: string; // 文件路径
  language?: string;
  prompt?: string;
}

export interface TranscriptionResponse {
  text: string;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
  }>;
  language?: string;
  confidence?: number;
}

export interface MinutesGenerationRequest {
  transcription: string;
  meetingType: string;
  participants: string[];
  meetingTitle: string;
  customPrompt?: string;
  language?: string;
}

export interface MinutesGenerationResponse {
  content: string;
  summary: string;
  actionItems: string[];
  keyDecisions: string[];
  participants: string[];
  meetingDate?: string;
}

export interface AIServiceStatus {
  whisperAvailable: boolean;
  ollamaAvailable: boolean;
  errors: string[];
  lastChecked: Date;
}

// AI服务类
export class AIService {
  private whisperEndpoint: string;
  private ollamaEndpoint: string;
  private timeout: number;

  constructor() {
    this.whisperEndpoint = config.ai.whisper.endpoint;
    this.ollamaEndpoint = config.ai.ollama.endpoint;
    this.timeout = config.ai.timeout;
  }

  // 检查服务可用性
  async checkServiceAvailability(): Promise<AIServiceStatus> {
    const errors: string[] = [];
    let whisperAvailable = false;
    let ollamaAvailable = false;

    // 检查Whisper服务
    try {
      const whisperHealthUrl = this.whisperEndpoint.replace('/v1/audio/transcriptions', '/health');
      const whisperResponse = await axios.get(whisperHealthUrl, {
        timeout: 5000
      });
      whisperAvailable = whisperResponse.status === 200;
      logger.info('Whisper service is available');
    } catch (error) {
      const errorMsg = `Whisper service unavailable: ${error}`;
      errors.push(errorMsg);
      logger.warn(errorMsg);
    }

    // 检查Ollama服务
    try {
      const ollamaHealthUrl = this.ollamaEndpoint.replace('/api/generate', '/api/tags');
      const ollamaResponse = await axios.get(ollamaHealthUrl, {
        timeout: 5000
      });
      ollamaAvailable = ollamaResponse.status === 200;
      logger.info('Ollama service is available');
    } catch (error) {
      const errorMsg = `Ollama service unavailable: ${error}`;
      errors.push(errorMsg);
      logger.warn(errorMsg);
    }

    return {
      whisperAvailable,
      ollamaAvailable,
      errors,
      lastChecked: new Date()
    };
  }

  // 语音转文字
  async transcribeAudio(request: TranscriptionRequest): Promise<TranscriptionResponse> {
    const startTime = Date.now();
    
    try {
      // 检查文件是否存在
      if (!fs.existsSync(request.audioFile)) {
        throw new AIServiceError('Audio file not found', 'whisper');
      }

      // 创建FormData
      const formData = new FormData();
      formData.append('file', fs.createReadStream(request.audioFile));
      formData.append('model', config.ai.whisper.model);
      
      if (request.language) {
        formData.append('language', request.language);
      }
      
      if (request.prompt) {
        formData.append('prompt', request.prompt);
      }
      
      // 请求时间戳和详细响应
      formData.append('timestamp_granularities[]', 'segment');
      formData.append('response_format', 'verbose_json');

      // 准备请求头
      const headers = {
        ...formData.getHeaders(),
        'Authorization': config.ai.whisper.apiKey ? `Bearer ${config.ai.whisper.apiKey}` : undefined
      };

      // 发送请求
      const response: AxiosResponse = await axios.post(
        this.whisperEndpoint,
        formData,
        {
          headers,
          timeout: this.timeout,
          maxContentLength: Infinity,
          maxBodyLength: Infinity
        }
      );

      if (response.status !== 200) {
        throw new AIServiceError(
          `Transcription failed with status ${response.status}`,
          'whisper',
          { status: response.status, data: response.data }
        );
      }

      const result = response.data;
      const duration = Date.now() - startTime;

      loggerUtils.logAIServiceCall('whisper', 'transcription', duration, true);

      return {
        text: result.text,
        segments: result.segments?.map((seg: any) => ({
          start: seg.start,
          end: seg.end,
          text: seg.text
        })),
        language: result.language,
        confidence: result.confidence
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      loggerUtils.logAIServiceCall('whisper', 'transcription', duration, false, error);
      
      if (error instanceof AIServiceError) {
        throw error;
      }
      
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          throw new AIServiceError('Whisper service is not running', 'whisper');
        }
        if (error.response?.status === 413) {
          throw new AIServiceError('Audio file is too large', 'whisper');
        }
        if (error.response?.status === 415) {
          throw new AIServiceError('Unsupported audio format', 'whisper');
        }
      }
      
      throw new AIServiceError(
        `Transcription failed: ${error}`,
        'whisper',
        { originalError: error }
      );
    }
  }

  // 生成会议纪要
  async generateMeetingMinutes(request: MinutesGenerationRequest): Promise<MinutesGenerationResponse> {
    const startTime = Date.now();
    
    try {
      const prompt = this.buildMinutesPrompt(request);
      
      const requestBody = {
        model: config.ai.ollama.model,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.3,
          top_p: 0.9,
          max_tokens: 3000,
          stop: ['\n\n---\n\n'] // 停止标记
        }
      };

      const headers: any = {
        'Content-Type': 'application/json'
      };

      if (config.ai.ollama.apiKey) {
        headers['Authorization'] = `Bearer ${config.ai.ollama.apiKey}`;
      }

      const response: AxiosResponse = await axios.post(
        this.ollamaEndpoint,
        requestBody,
        {
          headers,
          timeout: this.timeout
        }
      );

      if (response.status !== 200) {
        throw new AIServiceError(
          `Minutes generation failed with status ${response.status}`,
          'ollama',
          { status: response.status, data: response.data }
        );
      }

      const result = response.data;
      const generatedContent = result.response || result.content;
      
      if (!generatedContent) {
        throw new AIServiceError('Empty response from Ollama service', 'ollama');
      }

      const duration = Date.now() - startTime;
      loggerUtils.logAIServiceCall('ollama', 'minutes_generation', duration, true);

      // 解析生成的内容
      return this.parseGeneratedMinutes(generatedContent, request);
    } catch (error) {
      const duration = Date.now() - startTime;
      loggerUtils.logAIServiceCall('ollama', 'minutes_generation', duration, false, error);
      
      if (error instanceof AIServiceError) {
        throw error;
      }
      
      if (axios.isAxiosError(error)) {
        if (error.code === 'ECONNREFUSED') {
          throw new AIServiceError('Ollama service is not running', 'ollama');
        }
        if (error.response?.status === 404) {
          throw new AIServiceError('Ollama model not found', 'ollama');
        }
      }
      
      throw new AIServiceError(
        `Minutes generation failed: ${error}`,
        'ollama',
        { originalError: error }
      );
    }
  }

  // 构建会议纪要生成提示词
  private buildMinutesPrompt(request: MinutesGenerationRequest): string {
    const basePrompt = `请根据以下会议转录内容生成结构化的会议纪要。请严格按照指定格式输出，不要添加额外的说明文字。

会议信息：
- 会议标题：${request.meetingTitle}
- 会议类型：${request.meetingType}
- 参会人员：${request.participants.join('、')}

转录内容：
${request.transcription}

请按照以下格式生成会议纪要：

# ${request.meetingTitle}

## 会议基本信息
- **会议时间**：${new Date().toLocaleDateString('zh-CN')}
- **参会人员**：${request.participants.join('、')}
- **会议类型**：${request.meetingType}

## 会议摘要
[用2-3句话概括会议的主要内容和目的]

## 主要讨论内容
[根据转录内容总结主要讨论点，分条列出，每条包含具体的讨论内容]

## 重要决策
[列出会议中达成的重要决策，每项决策要明确具体]

## 行动项
[列出后续需要执行的具体行动，格式：- [负责人] 任务描述 (截止时间)]

## 关键结论
[总结会议的主要结论和成果]

请确保内容准确、结构清晰、重点突出。所有内容都应该基于提供的转录文本，不要添加转录中没有的信息。`;
    
    return request.customPrompt || basePrompt;
  }

  // 解析生成的会议纪要
  private parseGeneratedMinutes(
    content: string, 
    request: MinutesGenerationRequest
  ): MinutesGenerationResponse {
    // 提取摘要
    let summary = '';
    const summaryMatch = content.match(/## 会议摘要\s*([\s\S]*?)(?=##|$)/i);
    if (summaryMatch) {
      summary = summaryMatch[1].trim().replace(/\[.*?\]/g, '').trim();
    }
    
    // 如果没有找到摘要，使用前200字符
    if (!summary) {
      summary = content.substring(0, 200).replace(/\n/g, ' ').trim() + '...';
    }

    // 提取行动项
    const actionItems: string[] = [];
    const actionItemRegex = /## 行动项\s*([\s\S]*?)(?=##|$)/i;
    const actionMatch = content.match(actionItemRegex);
    if (actionMatch) {
      const actionText = actionMatch[1];
      const items = actionText.split(/\n/).filter(line => line.trim().startsWith('-'));
      actionItems.push(...items.map(item => item.replace(/^-\s*/, '').trim()).filter(item => item.length > 0));
    }

    // 提取关键决策
    const keyDecisions: string[] = [];
    const decisionRegex = /## (?:重要决策|决策事项)\s*([\s\S]*?)(?=##|$)/i;
    const decisionMatch = content.match(decisionRegex);
    if (decisionMatch) {
      const decisionText = decisionMatch[1];
      const decisions = decisionText.split(/\n/).filter(line => line.trim().startsWith('-'));
      keyDecisions.push(...decisions.map(item => item.replace(/^-\s*/, '').trim()).filter(item => item.length > 0));
    }

    return {
      content,
      summary,
      actionItems,
      keyDecisions,
      participants: request.participants,
      meetingDate: new Date().toISOString()
    };
  }

  // 优化转录文本（可选功能）
  async optimizeTranscription(text: string): Promise<string> {
    const startTime = Date.now();
    
    try {
      const prompt = `请优化以下会议转录文本，修正明显的语音识别错误，改善标点符号和段落结构，但保持原意不变：

${text}

请直接输出优化后的文本，不要添加任何说明。`;
      
      const requestBody = {
        model: config.ai.ollama.model,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.1,
          top_p: 0.8,
          max_tokens: 2000
        }
      };

      const headers: any = {
        'Content-Type': 'application/json'
      };

      if (config.ai.ollama.apiKey) {
        headers['Authorization'] = `Bearer ${config.ai.ollama.apiKey}`;
      }

      const response: AxiosResponse = await axios.post(
        this.ollamaEndpoint,
        requestBody,
        {
          headers,
          timeout: this.timeout
        }
      );

      const result = response.data;
      const optimizedText = result.response || result.content || text;
      
      const duration = Date.now() - startTime;
      loggerUtils.logAIServiceCall('ollama', 'text_optimization', duration, true);
      
      return optimizedText;
    } catch (error) {
      const duration = Date.now() - startTime;
      loggerUtils.logAIServiceCall('ollama', 'text_optimization', duration, false, error);
      
      logger.warn('Text optimization failed, returning original text:', error);
      return text; // 如果优化失败，返回原文本
    }
  }

  // 提取关键词
  async extractKeywords(text: string, maxKeywords: number = 10): Promise<string[]> {
    try {
      const prompt = `请从以下文本中提取${maxKeywords}个最重要的关键词，用逗号分隔：

${text.substring(0, 1000)}

关键词：`;
      
      const requestBody = {
        model: config.ai.ollama.model,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.2,
          max_tokens: 100
        }
      };

      const response: AxiosResponse = await axios.post(
        this.ollamaEndpoint,
        requestBody,
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 30000
        }
      );

      const result = response.data;
      const keywordsText = result.response || result.content || '';
      
      return keywordsText
        .split(',')
        .map((keyword: string) => keyword.trim())
        .filter((keyword: string) => keyword.length > 0)
        .slice(0, maxKeywords);
    } catch (error) {
      logger.warn('Keyword extraction failed:', error);
      return [];
    }
  }
}

// 创建AI服务实例
export const aiService = new AIService();

// 模拟AI服务（用于开发和测试）
export class MockAIService {
  async checkServiceAvailability(): Promise<AIServiceStatus> {
    return {
      whisperAvailable: false,
      ollamaAvailable: false,
      errors: ['使用模拟AI服务，实际AI服务未连接'],
      lastChecked: new Date()
    };
  }

  async transcribeAudio(request: TranscriptionRequest): Promise<TranscriptionResponse> {
    // 模拟处理时间
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const fileName = path.basename(request.audioFile);
    const mockTranscription = `这是一段模拟的会议转录内容。会议讨论了${fileName}相关的技术方案。

张三：大家好，今天我们来讨论一下项目的技术架构。

李四：我认为我们应该采用微服务架构，这样可以提高系统的可扩展性。

王五：同意，但是我们需要考虑服务间通信的复杂性。

张三：那我们先确定技术栈，前端用React，后端用Node.js。

李四：好的，数据库我建议用PostgreSQL。

王五：没问题，那我们下周开始搭建开发环境。

张三：行，那今天的会议就到这里，大家有什么问题可以随时沟通。`;
    
    return {
      text: mockTranscription,
      segments: [
        { start: 0, end: 10, text: "这是一段模拟的会议转录内容。" },
        { start: 10, end: 25, text: "张三：大家好，今天我们来讨论一下项目的技术架构。" },
        { start: 25, end: 40, text: "李四：我认为我们应该采用微服务架构，这样可以提高系统的可扩展性。" },
        { start: 40, end: 55, text: "王五：同意，但是我们需要考虑服务间通信的复杂性。" },
        { start: 55, end: 70, text: "张三：那我们先确定技术栈，前端用React，后端用Node.js。" },
        { start: 70, end: 85, text: "李四：好的，数据库我建议用PostgreSQL。" },
        { start: 85, end: 100, text: "王五：没问题，那我们下周开始搭建开发环境。" },
        { start: 100, end: 115, text: "张三：行，那今天的会议就到这里，大家有什么问题可以随时沟通。" }
      ],
      language: 'zh',
      confidence: 0.95
    };
  }

  async generateMeetingMinutes(request: MinutesGenerationRequest): Promise<MinutesGenerationResponse> {
    // 模拟处理时间
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    const content = `# ${request.meetingTitle}

## 会议基本信息
- **会议时间**：${new Date().toLocaleDateString('zh-CN')}
- **参会人员**：${request.participants.join('、')}
- **会议类型**：${request.meetingType}

## 会议摘要
本次会议主要讨论了项目的技术架构选型，确定了使用微服务架构和相关技术栈。

## 主要讨论内容
- 技术架构选型：讨论了微服务架构的优势和挑战
- 技术栈确定：前端使用React，后端使用Node.js
- 数据库选择：确定使用PostgreSQL作为主数据库
- 开发环境搭建：计划下周开始环境搭建工作

## 重要决策
- 采用微服务架构提高系统可扩展性
- 确定技术栈：React + Node.js + PostgreSQL
- 下周开始搭建开发环境

## 行动项
- [李四] 完成技术架构详细设计 (下周五前)
- [王五] 搭建开发环境 (下周内)
- [张三] 整理项目需求文档 (本周内)

## 关键结论
团队对技术架构选型达成一致，将按计划推进项目开发工作。`;
    
    return {
      content,
      summary: '本次会议主要讨论了项目的技术架构选型，确定了使用微服务架构和相关技术栈。',
      actionItems: [
        '[李四] 完成技术架构详细设计 (下周五前)',
        '[王五] 搭建开发环境 (下周内)',
        '[张三] 整理项目需求文档 (本周内)'
      ],
      keyDecisions: [
        '采用微服务架构提高系统可扩展性',
        '确定技术栈：React + Node.js + PostgreSQL',
        '下周开始搭建开发环境'
      ],
      participants: request.participants,
      meetingDate: new Date().toISOString()
    };
  }

  async optimizeTranscription(text: string): Promise<string> {
    await new Promise(resolve => setTimeout(resolve, 1000));
    return text; // 模拟服务直接返回原文本
  }

  async extractKeywords(text: string, maxKeywords: number = 10): Promise<string[]> {
    await new Promise(resolve => setTimeout(resolve, 500));
    return ['技术架构', '微服务', 'React', 'Node.js', 'PostgreSQL', '开发环境'];
  }
}

// 导出AI服务实例
export const getAIService = (): AIService | MockAIService => {
  const useMockService = process.env.USE_MOCK_AI === 'true' || process.env.NODE_ENV === 'development';
  return useMockService ? new MockAIService() : aiService;
};