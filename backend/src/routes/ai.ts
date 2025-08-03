import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, ValidationError, NotFoundError, AIServiceError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess } from '@/middleware/auth';
import { AIService } from '@/services/aiService';
import { getWebSocketService } from '@/services/websocket';

const router = Router();
const aiService = new AIService();

// 验证模式
const transcribeSchema = z.object({
  recordingId: z.string().uuid('Invalid recording ID'),
  language: z.string().optional(),
  model: z.string().optional()
});

const generateMinutesSchema = z.object({
  transcriptionId: z.string().uuid('Invalid transcription ID'),
  template: z.enum(['standard', 'detailed', 'summary', 'action_items']).default('standard'),
  language: z.string().default('zh-CN'),
  extractKeywords: z.boolean().default(true),
  extractActionItems: z.boolean().default(true),
  extractDecisions: z.boolean().default(true),
  customPrompt: z.string().optional()
});

const optimizeTextSchema = z.object({
  text: z.string().min(1, 'Text is required').max(10000, 'Text too long'),
  type: z.enum(['grammar', 'clarity', 'conciseness', 'professional', 'summary']),
  language: z.string().default('zh-CN'),
  targetLength: z.number().min(50).max(5000).optional()
});

const extractKeywordsSchema = z.object({
  text: z.string().min(1, 'Text is required').max(10000, 'Text too long'),
  maxKeywords: z.number().min(1).max(50).default(10),
  language: z.string().default('zh-CN')
});

const analyzeContentSchema = z.object({
  text: z.string().min(1, 'Text is required').max(10000, 'Text too long'),
  analysisType: z.enum(['sentiment', 'topics', 'entities', 'summary', 'action_items']),
  language: z.string().default('zh-CN')
});

const translateSchema = z.object({
  text: z.string().min(1, 'Text is required').max(5000, 'Text too long'),
  targetLanguage: z.string().min(2, 'Target language is required'),
  sourceLanguage: z.string().optional()
});

// 检查AI服务状态
router.get('/status', authMiddleware, asyncHandler(async (req, res) => {
  try {
    const status = await aiService.checkServiceStatus();
    sendSuccessResponse(res, status, 'AI service status retrieved successfully');
  } catch (error) {
    logger.error('Failed to check AI service status:', error);
    throw new AIServiceError('Failed to check AI service status');
  }
}));

// 转录音频
router.post('/transcribe', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = transcribeSchema.parse(req.body);
  const { recordingId, language, model } = validatedData;
  const userId = req.user!.id;
  
  // 验证录音访问权限
  const recording = await prisma.recording.findFirst({
    where: {
      id: recordingId,
      project: {
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } }
        ]
      }
    },
    select: {
      id: true,
      title: true,
      filePath: true,
      projectId: true,
      transcription: {
        select: {
          id: true,
          status: true
        }
      }
    }
  });
  
  if (!recording) {
    throw new NotFoundError('Recording not found or access denied');
  }
  
  // 检查是否已有转录任务
  if (recording.transcription && recording.transcription.status === 'PROCESSING') {
    throw new ValidationError('Transcription is already in progress');
  }
  
  try {
    // 启动异步转录任务
    processTranscriptionAsync(recordingId, userId, language, model);
    
    sendSuccessResponse(res, {
      recordingId,
      status: 'PROCESSING',
      message: 'Transcription started successfully'
    }, 'Transcription started successfully');
  } catch (error) {
    logger.error('Failed to start transcription:', error);
    throw new AIServiceError('Failed to start transcription');
  }
}));

// 生成会议纪要
router.post('/generate-minutes', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = generateMinutesSchema.parse(req.body);
  const { transcriptionId, template, language, extractKeywords, extractActionItems, extractDecisions, customPrompt } = validatedData;
  const userId = req.user!.id;
  
  // 验证转录访问权限
  const transcription = await prisma.transcription.findFirst({
    where: {
      id: transcriptionId,
      recording: {
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      }
    },
    select: {
      id: true,
      content: true,
      status: true,
      recording: {
        select: {
          id: true,
          title: true,
          projectId: true
        }
      }
    }
  });
  
  if (!transcription) {
    throw new NotFoundError('Transcription not found or access denied');
  }
  
  if (transcription.status !== 'COMPLETED') {
    throw new ValidationError('Transcription is not completed yet');
  }
  
  if (!transcription.content) {
    throw new ValidationError('Transcription content is empty');
  }
  
  try {
    // 启动异步会议纪要生成任务
    generateMinutesAsync(transcriptionId, userId, {
      template,
      language,
      extractKeywords,
      extractActionItems,
      extractDecisions,
      customPrompt
    });
    
    sendSuccessResponse(res, {
      transcriptionId,
      status: 'PROCESSING',
      message: 'Meeting minutes generation started successfully'
    }, 'Meeting minutes generation started successfully');
  } catch (error) {
    logger.error('Failed to start minutes generation:', error);
    throw new AIServiceError('Failed to start minutes generation');
  }
}));

// 优化文本
router.post('/optimize-text', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = optimizeTextSchema.parse(req.body);
  const { text, type, language, targetLength } = validatedData;
  
  try {
    const optimizedText = await aiService.optimizeText({
      text,
      type,
      language,
      targetLength
    });
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'AI_TEXT_OPTIMIZE',
        resource: 'AIService',
        resourceId: 'text-optimization',
        newData: JSON.stringify({
          type,
          language,
          originalLength: text.length,
          optimizedLength: optimizedText.length
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    sendSuccessResponse(res, {
      originalText: text,
      optimizedText,
      type,
      language,
      improvements: {
        originalLength: text.length,
        optimizedLength: optimizedText.length,
        compressionRatio: optimizedText.length / text.length
      }
    }, 'Text optimized successfully');
  } catch (error) {
    logger.error('Failed to optimize text:', error);
    throw new AIServiceError('Failed to optimize text');
  }
}));

// 提取关键词
router.post('/extract-keywords', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = extractKeywordsSchema.parse(req.body);
  const { text, maxKeywords, language } = validatedData;
  
  try {
    const keywords = await aiService.extractKeywords({
      text,
      maxKeywords,
      language
    });
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'AI_KEYWORD_EXTRACT',
        resource: 'AIService',
        resourceId: 'keyword-extraction',
        newData: JSON.stringify({
          language,
          maxKeywords,
          textLength: text.length,
          keywordsCount: keywords.length
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    sendSuccessResponse(res, {
      keywords,
      textLength: text.length,
      language,
      extractedCount: keywords.length
    }, 'Keywords extracted successfully');
  } catch (error) {
    logger.error('Failed to extract keywords:', error);
    throw new AIServiceError('Failed to extract keywords');
  }
}));

// 分析内容
router.post('/analyze-content', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = analyzeContentSchema.parse(req.body);
  const { text, analysisType, language } = validatedData;
  
  try {
    let result;
    
    switch (analysisType) {
      case 'sentiment':
        result = await aiService.analyzeSentiment({ text, language });
        break;
      case 'topics':
        result = await aiService.extractTopics({ text, language });
        break;
      case 'entities':
        result = await aiService.extractEntities({ text, language });
        break;
      case 'summary':
        result = await aiService.generateSummary({ text, language });
        break;
      case 'action_items':
        result = await aiService.extractActionItems({ text, language });
        break;
      default:
        throw new ValidationError('Invalid analysis type');
    }
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'AI_CONTENT_ANALYZE',
        resource: 'AIService',
        resourceId: 'content-analysis',
        newData: JSON.stringify({
          analysisType,
          language,
          textLength: text.length
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    sendSuccessResponse(res, {
      analysisType,
      result,
      textLength: text.length,
      language
    }, `Content ${analysisType} analysis completed successfully`);
  } catch (error) {
    logger.error(`Failed to analyze content (${analysisType}):`, error);
    throw new AIServiceError(`Failed to analyze content: ${analysisType}`);
  }
}));

// 翻译文本
router.post('/translate', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = translateSchema.parse(req.body);
  const { text, targetLanguage, sourceLanguage } = validatedData;
  
  try {
    const translatedText = await aiService.translateText({
      text,
      targetLanguage,
      sourceLanguage
    });
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId: req.user!.id,
        action: 'AI_TEXT_TRANSLATE',
        resource: 'AIService',
        resourceId: 'text-translation',
        newData: JSON.stringify({
          sourceLanguage: sourceLanguage || 'auto',
          targetLanguage,
          textLength: text.length,
          translatedLength: translatedText.length
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    sendSuccessResponse(res, {
      originalText: text,
      translatedText,
      sourceLanguage: sourceLanguage || 'auto-detected',
      targetLanguage,
      textLength: text.length,
      translatedLength: translatedText.length
    }, 'Text translated successfully');
  } catch (error) {
    logger.error('Failed to translate text:', error);
    throw new AIServiceError('Failed to translate text');
  }
}));

// 获取AI使用统计
router.get('/usage-stats', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { startDate, endDate } = req.query;
  
  // 构建日期范围
  const dateFilter: any = {};
  if (startDate) {
    dateFilter.gte = new Date(startDate as string);
  }
  if (endDate) {
    dateFilter.lte = new Date(endDate as string);
  }
  
  // 获取AI使用统计
  const [transcriptionStats, minutesStats, aiActionStats] = await Promise.all([
    // 转录统计
    prisma.transcription.groupBy({
      by: ['status'],
      where: {
        recording: {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        },
        ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
      },
      _count: { status: true }
    }),
    
    // 会议纪要统计
    prisma.meetingMinutes.groupBy({
      by: ['status'],
      where: {
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        },
        ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
      },
      _count: { status: true }
    }),
    
    // AI操作统计
    prisma.auditLog.groupBy({
      by: ['action'],
      where: {
        userId,
        action: {
          in: ['AI_TEXT_OPTIMIZE', 'AI_KEYWORD_EXTRACT', 'AI_CONTENT_ANALYZE', 'AI_TEXT_TRANSLATE']
        },
        ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
      },
      _count: { action: true }
    })
  ]);
  
  // 获取最近的AI活动
  const recentActivity = await prisma.auditLog.findMany({
    where: {
      userId,
      action: {
        in: [
          'AI_TEXT_OPTIMIZE',
          'AI_KEYWORD_EXTRACT',
          'AI_CONTENT_ANALYZE',
          'AI_TEXT_TRANSLATE',
          'TRANSCRIPTION_START',
          'MINUTES_GENERATE'
        ]
      },
      ...(Object.keys(dateFilter).length > 0 ? { createdAt: dateFilter } : {})
    },
    select: {
        id: true,
        action: true,
        newData: true,
        createdAt: true
      },
    orderBy: { createdAt: 'desc' },
    take: 20
  });
  
  const stats = {
    transcriptions: transcriptionStats.reduce((acc, stat) => {
      acc[stat.status] = stat._count.status;
      return acc;
    }, {} as Record<string, number>),
    
    meetingMinutes: minutesStats.reduce((acc, stat) => {
      acc[stat.status] = stat._count.status;
      return acc;
    }, {} as Record<string, number>),
    
    aiActions: aiActionStats.reduce((acc, stat) => {
      acc[stat.action] = stat._count.action;
      return acc;
    }, {} as Record<string, number>),
    
    totalUsage: {
      transcriptions: transcriptionStats.reduce((sum, stat) => sum + stat._count.status, 0),
      meetingMinutes: minutesStats.reduce((sum, stat) => sum + stat._count.status, 0),
      aiActions: aiActionStats.reduce((sum, stat) => sum + stat._count.action, 0)
    },
    
    recentActivity
  };
  
  sendSuccessResponse(res, stats, 'AI usage statistics retrieved successfully');
}));

// 异步转录处理函数
async function processTranscriptionAsync(
  recordingId: string,
  userId: string,
  language?: string,
  model?: string
) {
  try {
    const webSocketService = getWebSocketService();
    
    // 获取录音信息
    const recording = await prisma.recording.findUnique({
      where: { id: recordingId },
      select: {
        id: true,
        title: true,
        filePath: true,
        projectId: true
      }
    });
    
    if (!recording) {
      throw new Error('Recording not found');
    }
    
    // 创建或更新转录记录
    let transcription = await prisma.transcription.upsert({
      where: { recordingId },
      update: {
        status: 'PROCESSING',
        startedAt: new Date()
      },
      create: {
        recordingId,
        status: 'PROCESSING',
        startedAt: new Date()
      }
    });
    
    // 通知开始转录
    webSocketService.emitRecordingProgress(recordingId, {
      type: 'transcription_started',
      status: 'PROCESSING',
      progress: 0
    });
    
    // 调用AI服务进行转录
    const result = await aiService.transcribeAudio({
      audioPath: recording.filePath,
      language,
      model
    });
    
    // 更新转录结果
    transcription = await prisma.transcription.update({
      where: { id: transcription.id },
      data: {
        content: result.text,
        confidence: result.confidence,
        language: result.language,
        duration: result.duration,
        status: 'COMPLETED',
        completedAt: new Date()
      }
    });
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'TRANSCRIPTION_COMPLETE',
        resource: 'Transcription',
        resourceId: transcription.id,
        newData: JSON.stringify({
          recordingTitle: recording.title,
          language: result.language,
          confidence: result.confidence,
          duration: result.duration
        })
      }
    });
    
    // 通知转录完成
    webSocketService.emitRecordingProgress(recordingId, {
      type: 'transcription_completed',
      status: 'COMPLETED',
      progress: 100,
      transcription
    });
    
    webSocketService.emitProjectUpdate(recording.projectId, {
      type: 'transcription_completed',
      recording: {
        id: recording.id,
        title: recording.title
      },
      transcription
    });
    
    logger.info(`Transcription completed for recording: ${recording.title}`);
  } catch (error) {
    logger.error('Transcription failed:', error);
    
    // 更新转录状态为失败
    await prisma.transcription.updateMany({
      where: { recordingId },
      data: {
        status: 'FAILED',
        error: error instanceof Error ? error.message : 'Unknown error',
        completedAt: new Date()
      }
    });
    
    // 通知转录失败
    const webSocketService = getWebSocketService();
    webSocketService.emitRecordingProgress(recordingId, {
      type: 'transcription_failed',
      status: 'FAILED',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
}

// 异步会议纪要生成函数
async function generateMinutesAsync(
  transcriptionId: string,
  userId: string,
  options: {
    template: string;
    language: string;
    extractKeywords: boolean;
    extractActionItems: boolean;
    extractDecisions: boolean;
    customPrompt?: string;
  }
) {
  try {
    const webSocketService = getWebSocketService();
    
    // 获取转录信息
    const transcription = await prisma.transcription.findUnique({
      where: { id: transcriptionId },
      select: {
        id: true,
        content: true,
        recording: {
          select: {
            id: true,
            title: true,
            projectId: true
          }
        }
      }
    });
    
    if (!transcription || !transcription.content) {
      throw new Error('Transcription not found or empty');
    }
    
    // 创建会议纪要记录
    let meetingMinutes = await prisma.meetingMinutes.create({
      data: {
        title: `Meeting Minutes - ${transcription.recording.title}`,
        projectId: transcription.recording.projectId,
        recordingId: transcription.recording.id,
        userId,
        status: 'PROCESSING'
      }
    });
    
    // 通知开始生成
    webSocketService.emitProjectUpdate(transcription.recording.projectId, {
      type: 'minutes_generation_started',
      meetingMinutes,
      recording: transcription.recording
    });
    
    // 调用AI服务生成会议纪要
    const result = await aiService.generateMeetingMinutes({
      transcription: transcription.content,
      template: options.template,
      language: options.language,
      extractKeywords: options.extractKeywords,
      extractActionItems: options.extractActionItems,
      extractDecisions: options.extractDecisions,
      customPrompt: options.customPrompt
    });
    
    // 更新会议纪要
    meetingMinutes = await prisma.meetingMinutes.update({
      where: { id: meetingMinutes.id },
      data: {
        content: result.content,
        summary: result.summary,
        actionItems: result.actionItems || [],
        decisions: result.decisions || [],
        keywords: result.keywords || [],
        status: 'COMPLETED'
      }
    });
    
    // 创建初始版本
    await prisma.minutesVersion.create({
      data: {
        minutesId: meetingMinutes.id,
        content: result.content,
        summary: result.summary,
        actionItems: result.actionItems || [],
        decisions: result.decisions || [],
        keywords: result.keywords || [],
        version: 1,
        userId,
        changeDescription: 'Initial AI-generated version'
      }
    });
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'MINUTES_GENERATE_COMPLETE',
        resource: 'MeetingMinutes',
        resourceId: meetingMinutes.id,
        newData: JSON.stringify({
          recordingTitle: transcription.recording.title,
          template: options.template,
          language: options.language,
          contentLength: result.content.length
        })
      }
    });
    
    // 通知生成完成
    webSocketService.emitProjectUpdate(transcription.recording.projectId, {
      type: 'minutes_generation_completed',
      meetingMinutes,
      recording: transcription.recording
    });
    
    logger.info(`Meeting minutes generated for recording: ${transcription.recording.title}`);
  } catch (error) {
    logger.error('Minutes generation failed:', error);
    
    // 更新状态为失败
    await prisma.meetingMinutes.updateMany({
      where: {
        recordingId: transcriptionId,
        status: 'PROCESSING'
      },
      data: {
        status: 'FAILED',
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    });
    
    // 通知生成失败
    const transcription = await prisma.transcription.findUnique({
      where: { id: transcriptionId },
      select: {
        recording: {
          select: {
            projectId: true
          }
        }
      }
    });
    
    if (transcription) {
      const webSocketService = getWebSocketService();
      webSocketService.emitProjectUpdate(transcription.recording.projectId, {
        type: 'minutes_generation_failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
}

export default router;