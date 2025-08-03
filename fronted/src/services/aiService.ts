// AI服务配置和接口
import { aiApi } from './api';

// AI服务配置
export interface AIServiceConfig {
  // Whisper语音转文字服务配置
  whisperEndpoint: string;
  whisperModel: string;
  
  // 大语言模型服务配置 (Ollama)
  ollamaEndpoint: string;
  ollamaModel: string;
  
  // 服务超时时间
  timeout: number;
}

// 默认配置
const defaultConfig: AIServiceConfig = {
  whisperEndpoint: 'http://localhost:9000/v1/audio/transcriptions',
  whisperModel: 'whisper-1',
  ollamaEndpoint: 'http://localhost:11434/api/generate',
  ollamaModel: 'llama2:7b',
  timeout: 300000 // 5分钟
};

// 语音转文字请求接口
export interface TranscriptionRequest {
  audioFile: File;
  language?: string;
  prompt?: string;
}

// 语音转文字响应接口
export interface TranscriptionResponse {
  text: string;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
  }>;
  language?: string;
}

// 会议纪要生成请求接口
export interface MinutesGenerationRequest {
  transcription: string;
  meetingType: string;
  participants: string[];
  meetingTitle: string;
  customPrompt?: string;
}

// 会议纪要生成响应接口
export interface MinutesGenerationResponse {
  content: string;
  summary: string;
  actionItems: string[];
  keyDecisions: string[];
}

// AI服务类
export class AIService {
  private config: AIServiceConfig;
  
  constructor(config?: Partial<AIServiceConfig>) {
    this.config = { ...defaultConfig, ...config };
  }
  
  // 检查服务可用性
  async checkServiceAvailability(): Promise<{
    whisperAvailable: boolean;
    ollamaAvailable: boolean;
    errors: string[];
  }> {
    try {
      const response = await aiApi.checkServiceStatus();
      return {
        whisperAvailable: response.data.whisperAvailable,
        ollamaAvailable: response.data.ollamaAvailable,
        errors: []
      };
    } catch (error) {
      console.error('检查AI服务状态失败:', error);
      return {
        whisperAvailable: false,
        ollamaAvailable: false,
        errors: [`AI服务检查失败: ${error}`]
      };
    }
  }
  
  // 语音转文字
  async transcribeAudio(request: TranscriptionRequest): Promise<TranscriptionResponse> {
    try {
      const response = await aiApi.transcribeAudio(request.audioFile, {
        language: request.language,
        prompt: request.prompt
      });
      
      return {
        text: response.data.text,
        segments: response.data.segments,
        language: request.language
      };
    } catch (error) {
      console.error('语音转文字失败:', error);
      throw new Error(`语音转文字失败: ${error}`);
    }
  }
  
  // 生成会议纪要
  async generateMeetingMinutes(request: MinutesGenerationRequest): Promise<MinutesGenerationResponse> {
    try {
      const response = await aiApi.generateMinutes({
        transcription: request.transcription,
        meetingType: request.meetingType,
        participants: request.participants,
        meetingTitle: request.meetingTitle,
        customPrompt: request.customPrompt
      });
      
      return {
        content: response.data.content,
        summary: response.data.summary,
        actionItems: response.data.actionItems,
        keyDecisions: response.data.keyDecisions
      };
    } catch (error) {
      console.error('会议纪要生成失败:', error);
      throw new Error(`会议纪要生成失败: ${error}`);
    }
  }
  
  // 构建会议纪要生成提示词（保留用于本地调试）
  private buildMinutesPrompt(request: MinutesGenerationRequest): string {
    const basePrompt = `请根据以下会议转录内容生成结构化的会议纪要：

会议信息：
- 会议标题：${request.meetingTitle}
- 会议类型：${request.meetingType}
- 参会人员：${request.participants.join('、')}

转录内容：
${request.transcription}

请按照以下格式生成会议纪要：

# 会议纪要

## 会议基本信息
- 会议时间：[从转录中提取或使用当前时间]
- 参会人员：${request.participants.join('、')}
- 会议主题：${request.meetingTitle}

## 主要讨论内容
[根据转录内容总结主要讨论点，分条列出]

## 决策事项
[列出会议中达成的重要决策]

## 行动项
[列出后续需要执行的具体行动，包括负责人和截止时间]

## 关键结论
[总结会议的主要结论和成果]

请确保内容准确、结构清晰、重点突出。`;
    
    return request.customPrompt || basePrompt;
  }
  
  // 解析生成的会议纪要
  private parseGeneratedMinutes(content: string): MinutesGenerationResponse {
    // 提取摘要（取前200字符作为摘要）
    const summary = content.substring(0, 200).replace(/\n/g, ' ').trim() + '...';
    
    // 提取行动项
    const actionItems: string[] = [];
    const actionItemRegex = /(?:行动项|后续行动|TODO|待办)([\s\S]*?)(?=##|$)/i;
    const actionMatch = content.match(actionItemRegex);
    if (actionMatch) {
      const actionText = actionMatch[1];
      const items = actionText.split(/[-•]/).filter(item => item.trim().length > 0);
      actionItems.push(...items.map(item => item.trim()));
    }
    
    // 提取关键决策
    const keyDecisions: string[] = [];
    const decisionRegex = /(?:决策事项|重要决策|决定)([\s\S]*?)(?=##|$)/i;
    const decisionMatch = content.match(decisionRegex);
    if (decisionMatch) {
      const decisionText = decisionMatch[1];
      const decisions = decisionText.split(/[-•]/).filter(item => item.trim().length > 0);
      keyDecisions.push(...decisions.map(item => item.trim()));
    }
    
    return {
      content,
      summary,
      actionItems,
      keyDecisions
    };
  }
}

// 创建默认AI服务实例
export const aiService = new AIService();

// 模拟AI服务（用于开发和演示）
export class MockAIService {
  // 模拟语音转文字
  async transcribeAudio(request: TranscriptionRequest): Promise<TranscriptionResponse> {
    // 模拟处理时间
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const mockTranscription = `这是一段模拟的会议转录内容。会议讨论了${request.audioFile.name}相关的技术方案。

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
      language: 'zh'
    };
  }
  
  // 模拟会议纪要生成
  async generateMeetingMinutes(request: MinutesGenerationRequest): Promise<MinutesGenerationResponse> {
    // 模拟处理时间
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    const mockContent = `# ${request.meetingTitle}

## 会议基本信息
- **会议时间**: ${new Date().toLocaleString('zh-CN')}
- **参会人员**: ${request.participants.join('、')}
- **会议主题**: ${request.meetingTitle}
- **会议类型**: ${request.meetingType}

## 主要讨论内容

### 1. 技术架构讨论
- 确定采用微服务架构设计
- 讨论了服务间通信方案
- 评估了系统可扩展性需求

### 2. 技术栈选型
- 前端框架：React + TypeScript
- 后端技术：Node.js + Express
- 数据库：PostgreSQL
- 缓存：Redis

### 3. 开发计划
- 下周开始搭建开发环境
- 制定详细的开发时间表
- 分配具体的开发任务

## 决策事项
1. **技术架构**：确认采用微服务架构
2. **技术栈**：React + Node.js + PostgreSQL
3. **开发环境**：下周完成搭建

## 行动项
- [ ] 李四负责后端架构设计 (截止时间: 下周五)
- [ ] 王五负责前端组件库搭建 (截止时间: 下周三)
- [ ] 张三负责项目管理和进度跟踪 (持续进行)
- [ ] 全员参与开发环境搭建 (截止时间: 下周一)

## 关键结论
本次会议成功确定了项目的技术方向和实施计划，为后续开发工作奠定了基础。团队对技术选型达成一致，开发计划清晰可行。

## 下次会议
- **时间**: 下周同一时间
- **议题**: 开发环境搭建进展汇报
- **参会人员**: 全体项目成员`;
    
    return {
      content: mockContent,
      summary: `本次${request.meetingTitle}确定了技术架构和开发计划，采用微服务架构，技术栈为React + Node.js + PostgreSQL，下周开始搭建开发环境。`,
      actionItems: [
        '李四负责后端架构设计 (截止时间: 下周五)',
        '王五负责前端组件库搭建 (截止时间: 下周三)',
        '张三负责项目管理和进度跟踪 (持续进行)',
        '全员参与开发环境搭建 (截止时间: 下周一)'
      ],
      keyDecisions: [
        '确认采用微服务架构',
        'React + Node.js + PostgreSQL技术栈',
        '下周完成开发环境搭建'
      ]
    };
  }
  
  // 检查服务可用性（模拟）
  async checkServiceAvailability(): Promise<{
    whisperAvailable: boolean;
    ollamaAvailable: boolean;
    errors: string[];
  }> {
    return {
      whisperAvailable: false,
      ollamaAvailable: false,
      errors: ['使用模拟AI服务，实际AI服务未连接']
    };
  }
}

// 创建模拟AI服务实例
export const mockAIService = new MockAIService();

// 根据环境选择AI服务
export const getAIService = () => {
  // 在开发环境中，可以通过环境变量控制使用真实服务还是模拟服务
  const useMockService = import.meta.env.VITE_USE_MOCK_AI === 'true' || true; // 默认使用模拟服务
  return useMockService ? mockAIService : aiService;
};