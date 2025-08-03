import { Router } from 'express';
import { z } from 'zod';
import path from 'path';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess, checkResourceOwner } from '@/middleware/auth';
import { audioUpload, processFileInfo, deleteFile, validateAudioFile } from '@/services/uploadService';
import { AIService } from '@/services/aiService';
import { getWebSocketService } from '@/services/websocket';
import { RecordingStatus } from '@prisma/client';
import { config } from '@/config';

const router = Router();

// 验证模式
const createRecordingSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long'),
  description: z.string().max(1000, 'Description too long').optional(),
  projectId: z.string().uuid('Invalid project ID')
});

const updateRecordingSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title too long').optional(),
  description: z.string().max(1000, 'Description too long').optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']).optional()
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  search: z.string().optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']).optional(),
  projectId: z.string().uuid().optional(),
  sortBy: z.enum(['title', 'createdAt', 'updatedAt', 'duration']).default('createdAt').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc').optional()
});

// 获取录音列表
router.get('/', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    search,
    status,
    projectId,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  const userId = req.user!.id;
  
  // 构建查询条件
  const where: any = {
    OR: [
      { userId },
      {
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      }
    ]
  };
  
  if (search) {
    where.AND = [
      where.OR ? { OR: where.OR } : {},
      {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } }
        ]
      }
    ];
    delete where.OR;
  }
  
  if (status) {
    where.status = status;
  }
  
  if (projectId) {
    where.projectId = projectId;
  }
  
  // 获取录音列表
  const [recordings, total] = await Promise.all([
    prisma.recording.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        duration: true,
        fileSize: true,
        filePath: true,
        createdAt: true,
        updatedAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        project: {
          select: {
            id: true,
            name: true
          }
        },
        transcription: {
          select: {
            id: true,
            status: true
          }
        },
        _count: {
          select: {
            meetingMinutes: true
          }
        }
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.recording.count({ where })
  ]);
  
  // 添加文件URL
  const recordingsWithUrl = recordings.map(recording => ({
    ...recording,
    fileUrl: recording.filePath ? `${req.protocol}://${req.get('host')}/uploads/${path.relative(config.upload.directory, recording.filePath).replace(/\\/g, '/')}` : null
  }));
  
  sendPaginatedResponse(res, recordingsWithUrl, total, page, limit, 'Recordings retrieved successfully');
}));

// 创建录音记录（上传音频文件）
router.post('/', authMiddleware, audioUpload.single('audio'), asyncHandler(async (req, res) => {
  const validatedData = createRecordingSchema.parse(req.body);
  const { title, description, projectId } = validatedData;
  const userId = req.user!.id;
  
  if (!req.file) {
    throw new ValidationError('Audio file is required');
  }
  
  // 验证项目访问权限
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } }
      ]
    }
  });
  
  if (!project) {
    throw new NotFoundError('Project not found or access denied');
  }
  
  // 验证音频文件
  const isValidAudio = await validateAudioFile(req.file.path);
  if (!isValidAudio) {
    await deleteFile(req.file.path);
    throw new ValidationError('Invalid audio file');
  }
  
  // 处理文件信息
  const fileInfo = processFileInfo(req.file, `${req.protocol}://${req.get('host')}`);
  
  // 创建录音记录
  const recording = await prisma.recording.create({
    data: {
      title,
      description,
      projectId,
      userId,
      filePath: req.file.path,
      fileName: req.file.filename,
      originalName: req.file.originalname,
      fileSize: req.file.size,
      mimeType: req.file.mimetype,
      status: 'PENDING'
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      duration: true,
      fileSize: true,
      filePath: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      project: {
        select: {
          id: true,
          name: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'RECORDING_CREATE',
      resource: 'Recording',
      resourceId: recording.id,
      newData: JSON.stringify({
        title,
        projectId,
        projectName: project.name,
        fileName: req.file.filename,
        fileSize: req.file.size
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 异步开始转录处理
  processRecordingAsync(recording.id, req.file.path);
  
  logger.info(`Recording created: ${title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, {
    ...recording,
    fileUrl: fileInfo.url
  }, 'Recording uploaded successfully', 201);
}));

// 获取单个录音详情
router.get('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const recording = await prisma.recording.findFirst({
    where: {
      id,
      OR: [
        { userId },
        {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      ]
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      duration: true,
      fileSize: true,
      filePath: true,
      fileName: true,
      originalName: true,
      mimeType: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      project: {
        select: {
          id: true,
          name: true,
          description: true
        }
      },
      transcription: {
        select: {
          id: true,
          content: true,
          status: true,
          language: true,
          confidence: true,
          createdAt: true,
          updatedAt: true
        }
      },
      meetingMinutes: {
        select: {
          id: true,
          title: true,
          status: true,
          createdAt: true
        },
        orderBy: { createdAt: 'desc' }
      }
    }
  });
  
  if (!recording) {
    throw new NotFoundError('Recording not found');
  }
  
  // 添加文件URL
  const recordingWithUrl = {
    ...recording,
    fileUrl: recording.filePath ? `${req.protocol}://${req.get('host')}/uploads/${path.relative(config.upload.directory, recording.filePath).replace(/\\/g, '/')}` : null
  };
  
  sendSuccessResponse(res, recordingWithUrl, 'Recording details retrieved successfully');
}));

// 更新录音信息
router.put('/:id', authMiddleware, checkResourceOwner('recording'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateRecordingSchema.parse(req.body);
  
  // 更新录音
  const updatedRecording = await prisma.recording.update({
    where: { id },
    data: {
      ...validatedData,
      status: validatedData.status as RecordingStatus | undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      duration: true,
      fileSize: true,
      filePath: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      project: {
        select: {
          id: true,
          name: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'RECORDING_UPDATE',
      resource: 'Recording',
      resourceId: id,
      newData: JSON.stringify(validatedData),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Recording updated: ${updatedRecording.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedRecording, 'Recording updated successfully');
}));

// 删除录音
router.delete('/:id', authMiddleware, checkResourceOwner('recording'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  
  // 获取录音信息
  const recording = await prisma.recording.findUnique({
    where: { id },
    select: {
      title: true,
      filePath: true,
      project: {
        select: {
          name: true
        }
      }
    }
  });
  
  if (!recording) {
    throw new NotFoundError('Recording not found');
  }
  
  // 删除相关的转录和会议纪要
  await prisma.$transaction(async (tx) => {
    // 删除会议纪要
    await tx.meetingMinutes.deleteMany({
      where: { recordingId: id }
    });
    
    // 删除转录
    await tx.transcription.deleteMany({
      where: { recordingId: id }
    });
    
    // 删除录音记录
    await tx.recording.delete({
      where: { id }
    });
  });
  
  // 删除文件
  if (recording.filePath) {
    try {
      await deleteFile(recording.filePath);
    } catch (error) {
      logger.warn(`Failed to delete recording file: ${recording.filePath}`, error);
    }
  }
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId: req.user!.id,
      action: 'RECORDING_DELETE',
      resource: 'Recording',
      resourceId: id,
      newData: JSON.stringify({
        title: recording.title,
        projectName: recording.project?.name
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Recording deleted: ${recording.title} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Recording deleted successfully');
}));

// 开始转录
router.post('/:id/transcribe', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 检查录音是否存在且用户有权限
  const recording = await prisma.recording.findFirst({
    where: {
      id,
      OR: [
        { userId },
        {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      ]
    },
    select: {
      id: true,
      title: true,
      filePath: true,
      status: true,
      transcription: {
        select: { id: true, status: true }
      }
    }
  });
  
  if (!recording) {
    throw new NotFoundError('Recording not found');
  }
  
  if (recording.status !== 'COMPLETED') {
    throw new ValidationError('Recording must be completed before transcription');
  }
  
  if (recording.transcription && recording.transcription.status === 'PROCESSING') {
    throw new ValidationError('Transcription is already in progress');
  }
  
  // 开始转录处理
  await processTranscriptionAsync(recording.id, recording.filePath!);
  
  sendSuccessResponse(res, null, 'Transcription started successfully');
}));

// 获取转录状态
router.get('/:id/transcription', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const transcription = await prisma.transcription.findFirst({
    where: {
      recordingId: id,
      recording: {
        OR: [
          { userId },
          {
            project: {
              OR: [
                { ownerId: userId },
                { members: { some: { userId } } }
              ]
            }
          }
        ]
      }
    },
    select: {
      id: true,
      content: true,
      status: true,
      language: true,
      confidence: true,
      processingTime: true,
      createdAt: true,
      updatedAt: true
    }
  });
  
  if (!transcription) {
    throw new NotFoundError('Transcription not found');
  }
  
  sendSuccessResponse(res, transcription, 'Transcription retrieved successfully');
}));

// 异步处理录音（获取音频元数据等）
async function processRecordingAsync(recordingId: string, filePath: string): Promise<void> {
  try {
    // 更新状态为处理中
    await prisma.recording.update({
      where: { id: recordingId },
      data: { status: 'PROCESSING' }
    });
    
    // 通知WebSocket客户端
    try {
      const webSocketService = getWebSocketService();
      const recording = await prisma.recording.findUnique({
        where: { id: recordingId },
        select: { userId: true }
      });
      
      if (recording) {
        webSocketService.emitRecordingProgress(recording.userId, {
          recordingId,
          status: 'PROCESSING',
          message: 'Processing audio file...'
        });
      }
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
    
    // 这里可以添加音频文件分析逻辑
    // 例如：获取音频时长、采样率等信息
    // 暂时模拟处理时间
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // 更新状态为完成
    await prisma.recording.update({
      where: { id: recordingId },
      data: {
        status: 'COMPLETED',
        // duration: audioDuration // 实际应该从音频文件中获取
      }
    });
    
    // 通知处理完成
    try {
      const webSocketService = getWebSocketService();
      const recording = await prisma.recording.findUnique({
        where: { id: recordingId },
        select: { userId: true }
      });
      
      if (recording) {
        webSocketService.emitRecordingProgress(recording.userId, {
          recordingId,
          status: 'COMPLETED',
          message: 'Audio file processed successfully'
        });
      }
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
    
    logger.info(`Recording processed successfully: ${recordingId}`);
  } catch (error) {
    logger.error(`Failed to process recording ${recordingId}:`, error);
    
    // 更新状态为失败
    await prisma.recording.update({
      where: { id: recordingId },
      data: { status: 'FAILED' }
    });
    
    // 通知处理失败
    try {
      const webSocketService = getWebSocketService();
      const recording = await prisma.recording.findUnique({
        where: { id: recordingId },
        select: { userId: true }
      });
      
      if (recording) {
        webSocketService.emitRecordingProgress(recording.userId, {
          recordingId,
          status: 'FAILED',
          message: 'Failed to process audio file',
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    } catch (wsError) {
      logger.warn('Failed to send WebSocket notification:', wsError);
    }
  }
}

// 异步处理转录
async function processTranscriptionAsync(recordingId: string, filePath: string): Promise<void> {
  try {
    // 创建或更新转录记录
    let transcription = await prisma.transcription.findFirst({
      where: { recordingId }
    });
    
    if (!transcription) {
      transcription = await prisma.transcription.create({
        data: {
          recordingId,
          status: 'PROCESSING',
          content: '',
          language: 'auto'
        }
      });
    } else {
      transcription = await prisma.transcription.update({
        where: { id: transcription.id },
        data: { status: 'PROCESSING' }
      });
    }
    
    // 通知开始转录
    try {
      const webSocketService = getWebSocketService();
      const recording = await prisma.recording.findUnique({
        where: { id: recordingId },
        select: { userId: true }
      });
      
      if (recording) {
        webSocketService.emitTranscriptionProgress(recording.userId, {
          recordingId,
          transcriptionId: transcription.id,
          status: 'PROCESSING',
          message: 'Starting transcription...'
        });
      }
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
    
    // 调用AI服务进行转录
    const aiService = new AIService();
    const startTime = Date.now();
    
    const transcriptionResult = await aiService.transcribeAudio({
      audioPath: filePath,
      language: 'auto'
    });
    
    const processingTime = Date.now() - startTime;
    
    // 更新转录结果
    await prisma.transcription.update({
      where: { id: transcription.id },
      data: {
        content: transcriptionResult.text,
        status: 'COMPLETED',
        language: transcriptionResult.language || 'auto',
        confidence: transcriptionResult.confidence,
        processingTime
      }
    });
    
    // 通知转录完成
    try {
      const webSocketService = getWebSocketService();
      const recording = await prisma.recording.findUnique({
        where: { id: recordingId },
        select: { userId: true }
      });
      
      if (recording) {
        webSocketService.emitTranscriptionProgress(recording.userId, {
          recordingId,
          transcriptionId: transcription.id,
          status: 'COMPLETED',
          message: 'Transcription completed successfully',
          result: transcriptionResult
        });
      }
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
    
    logger.info(`Transcription completed successfully: ${transcription.id}`);
  } catch (error) {
    logger.error(`Failed to transcribe recording ${recordingId}:`, error);
    
    // 更新状态为失败
    const transcription = await prisma.transcription.findFirst({
      where: { recordingId }
    });
    
    if (transcription) {
      await prisma.transcription.update({
        where: { id: transcription.id },
        data: { status: 'FAILED' }
      });
    }
    
    // 通知转录失败
    try {
      const webSocketService = getWebSocketService();
      const recording = await prisma.recording.findUnique({
        where: { id: recordingId },
        select: { userId: true }
      });
      
      if (recording) {
        webSocketService.emitTranscriptionProgress(recording.userId, {
          recordingId,
          transcriptionId: transcription?.id,
          status: 'FAILED',
          message: 'Transcription failed',
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    } catch (wsError) {
      logger.warn('Failed to send WebSocket notification:', wsError);
    }
  }
}

export default router;