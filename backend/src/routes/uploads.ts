import { Router } from 'express';
import { z } from 'zod';
import path from 'path';
import fs from 'fs/promises';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendErrorResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess } from '@/middleware/auth';
import {
  audioUpload,
  imageUpload,
  documentUpload,
  generalUpload,
  processFileInfo,
  validateFileSize,
  validateFileType,
  deleteFile,
  UploadService,
  formatFileSize
} from '@/services/uploadService';
import { config } from '@/config';

const router = Router();

// 验证模式
const uploadQuerySchema = z.object({
  projectId: z.string().uuid('Invalid project ID').optional(),
  type: z.enum(['audio', 'image', 'document', 'general']).default('general')
});

const deleteFileSchema = z.object({
  filePath: z.string().min(1, 'File path is required')
});

// 上传音频文件
router.post('/audio', authMiddleware, audioUpload.single('audio'), asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ValidationError('No audio file provided');
  }
  
  const { projectId } = uploadQuerySchema.parse(req.query);
  const userId = req.user!.id;
  
  // 如果指定了项目，验证访问权限
  if (projectId) {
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
      // 删除已上传的文件
      await deleteFile(req.file.path);
      throw new NotFoundError('Project not found or access denied');
    }
  }
  
  try {
    // 处理文件信息
    const fileInfo = await processFileInfo(req.file, 'audio');
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_UPLOAD',
        resource: 'File',
        resourceId: fileInfo.filename,
        newData: JSON.stringify({
          originalName: fileInfo.originalName,
          size: fileInfo.size,
          type: 'audio',
          projectId
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`Audio file uploaded: ${fileInfo.originalName} by ${req.user!.email}`);
    
    sendSuccessResponse(res, {
      file: fileInfo,
      uploadType: 'audio',
      projectId
    }, 'Audio file uploaded successfully', 201);
  } catch (error) {
    // 删除已上传的文件
    await deleteFile(req.file.path);
    throw error;
  }
}));

// 上传图片文件
router.post('/image', authMiddleware, imageUpload.single('image'), asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ValidationError('No image file provided');
  }
  
  const { projectId } = uploadQuerySchema.parse(req.query);
  const userId = req.user!.id;
  
  // 如果指定了项目，验证访问权限
  if (projectId) {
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
      // 删除已上传的文件
      await deleteFile(req.file.path);
      throw new NotFoundError('Project not found or access denied');
    }
  }
  
  try {
    // 处理文件信息
    const fileInfo = await processFileInfo(req.file, 'image');
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_UPLOAD',
        resource: 'File',
        resourceId: fileInfo.filename,
        newData: JSON.stringify({
          originalName: fileInfo.originalName,
          size: fileInfo.size,
          type: 'image',
          projectId
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`Image file uploaded: ${fileInfo.originalName} by ${req.user!.email}`);
    
    sendSuccessResponse(res, {
      file: fileInfo,
      uploadType: 'image',
      projectId
    }, 'Image file uploaded successfully', 201);
  } catch (error) {
    // 删除已上传的文件
    await deleteFile(req.file.path);
    throw error;
  }
}));

// 上传文档文件
router.post('/document', authMiddleware, documentUpload.single('document'), asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ValidationError('No document file provided');
  }
  
  const { projectId } = uploadQuerySchema.parse(req.query);
  const userId = req.user!.id;
  
  // 如果指定了项目，验证访问权限
  if (projectId) {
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
      // 删除已上传的文件
      await deleteFile(req.file.path);
      throw new NotFoundError('Project not found or access denied');
    }
  }
  
  try {
    // 处理文件信息
    const fileInfo = await processFileInfo(req.file, 'document');
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_UPLOAD',
        resource: 'File',
        resourceId: fileInfo.filename,
        newData: JSON.stringify({
          originalName: fileInfo.originalName,
          size: fileInfo.size,
          type: 'document',
          projectId
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`Document file uploaded: ${fileInfo.originalName} by ${req.user!.email}`);
    
    sendSuccessResponse(res, {
      file: fileInfo,
      uploadType: 'document',
      projectId
    }, 'Document file uploaded successfully', 201);
  } catch (error) {
    // 删除已上传的文件
    await deleteFile(req.file.path);
    throw error;
  }
}));

// 通用文件上传
router.post('/general', authMiddleware, generalUpload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ValidationError('No file provided');
  }
  
  const { projectId } = uploadQuerySchema.parse(req.query);
  const userId = req.user!.id;
  
  // 如果指定了项目，验证访问权限
  if (projectId) {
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
      // 删除已上传的文件
      await deleteFile(req.file.path);
      throw new NotFoundError('Project not found or access denied');
    }
  }
  
  try {
    // 处理文件信息
    const fileInfo = await processFileInfo(req.file, 'other');
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_UPLOAD',
        resource: 'File',
        resourceId: fileInfo.filename,
        newData: JSON.stringify({
          originalName: fileInfo.originalName,
          size: fileInfo.size,
          type: 'general',
          projectId
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`File uploaded: ${fileInfo.originalName} by ${req.user!.email}`);
    
    sendSuccessResponse(res, {
      file: fileInfo,
      uploadType: 'general',
      projectId
    }, 'File uploaded successfully', 201);
  } catch (error) {
    // 删除已上传的文件
    await deleteFile(req.file.path);
    throw error;
  }
}));

// 多文件上传
router.post('/multiple', authMiddleware, generalUpload.array('files', 10), asyncHandler(async (req, res) => {
  const files = req.files as Express.Multer.File[];
  
  if (!files || files.length === 0) {
    throw new ValidationError('No files provided');
  }
  
  const { projectId } = uploadQuerySchema.parse(req.query);
  const userId = req.user!.id;
  
  // 如果指定了项目，验证访问权限
  if (projectId) {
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
      // 删除所有已上传的文件
      await Promise.all(files.map(file => deleteFile(file.path)));
      throw new NotFoundError('Project not found or access denied');
    }
  }
  
  try {
    // 处理所有文件信息
    const fileInfos = await Promise.all(
      files.map(file => processFileInfo(file, 'other'))
    );
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'MULTIPLE_FILE_UPLOAD',
        resource: 'File',
        resourceId: `multiple-${Date.now()}`,
        newData: JSON.stringify({
          fileCount: files.length,
          totalSize: files.reduce((sum, file) => sum + file.size, 0),
          files: fileInfos.map(info => ({
            originalName: info.originalName,
            size: info.size
          })),
          projectId
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`Multiple files uploaded: ${files.length} files by ${req.user!.email}`);
    
    sendSuccessResponse(res, {
      files: fileInfos,
      uploadType: 'multiple',
      count: files.length,
      totalSize: files.reduce((sum, file) => sum + file.size, 0),
      projectId
    }, 'Multiple files uploaded successfully', 201);
  } catch (error) {
    // 删除所有已上传的文件
    await Promise.all(files.map(file => deleteFile(file.path)));
    throw error;
  }
}));

// 删除文件
router.delete('/file', authMiddleware, asyncHandler(async (req, res) => {
  const { filePath } = deleteFileSchema.parse(req.body);
  const userId = req.user!.id;
  
  // 验证文件路径安全性
  const normalizedPath = path.normalize(filePath);
  const uploadsDir = path.resolve(config.upload.directory);
  const fullPath = path.resolve(uploadsDir, normalizedPath);
  
  if (!fullPath.startsWith(uploadsDir)) {
    throw new ValidationError('Invalid file path');
  }
  
  try {
    // 检查文件是否存在
    await fs.access(fullPath);
    
    // 删除文件
    await deleteFile(fullPath);
    
    // 记录审计日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_DELETE',
        resource: 'File',
        resourceId: normalizedPath,
        newData: JSON.stringify({
          filePath: normalizedPath
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`File deleted: ${normalizedPath} by ${req.user!.email}`);
    
    sendSuccessResponse(res, null, 'File deleted successfully');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new NotFoundError('File not found');
    }
    throw error;
  }
}));

// 获取文件信息
router.get('/info/:filename', authMiddleware, asyncHandler(async (req, res) => {
  const { filename } = req.params;
  
  // 验证文件名安全性
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    throw new ValidationError('Invalid filename');
  }
  
  const uploadsDir = path.resolve(config.upload.directory);
  const filePath = path.join(uploadsDir, filename);
  
  try {
    const stats = await fs.stat(filePath);
    
    if (!stats.isFile()) {
      throw new NotFoundError('File not found');
    }
    
    const fileInfo = {
      filename,
      size: stats.size,
      formattedSize: formatFileSize(stats.size),
      createdAt: stats.birthtime,
      modifiedAt: stats.mtime,
      isFile: stats.isFile(),
      isDirectory: stats.isDirectory()
    };
    
    sendSuccessResponse(res, fileInfo, 'File information retrieved successfully');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new NotFoundError('File not found');
    }
    throw error;
  }
}));

// 下载文件
router.get('/download/:filename', authMiddleware, asyncHandler(async (req, res) => {
  const { filename } = req.params;
  const userId = req.user!.id;
  
  // 验证文件名安全性
  if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    throw new ValidationError('Invalid filename');
  }
  
  const uploadsDir = path.resolve(config.upload.directory);
  const filePath = path.join(uploadsDir, filename);
  
  try {
    // 检查文件是否存在
    await fs.access(filePath);
    const stats = await fs.stat(filePath);
    
    if (!stats.isFile()) {
      throw new NotFoundError('File not found');
    }
    
    // 记录下载日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_DOWNLOAD',
        resource: 'File',
        resourceId: filename,
        newData: JSON.stringify({
          filename,
          size: stats.size
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    // 设置响应头
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', stats.size.toString());
    
    // 发送文件
    res.sendFile(filePath);
    
    logger.info(`File downloaded: ${filename} by ${req.user!.email}`);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new NotFoundError('File not found');
    }
    throw error;
  }
}));

// 获取上传统计信息
router.get('/stats', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { projectId } = req.query;
  
  try {
    // 获取目录统计
    const directoryStats = await UploadService.getUploadStats();
    
    // 获取用户上传统计
    const userUploadStats = await prisma.auditLog.groupBy({
      by: ['action'],
      where: {
        userId,
        action: {
          in: ['FILE_UPLOAD', 'MULTIPLE_FILE_UPLOAD']
        },
        ...(projectId ? {
          newData: {
            contains: `"projectId":"${projectId}"`
          }
        } : {})
      },
      _count: { action: true }
    });
    
    // 获取最近上传记录
    const recentUploads = await prisma.auditLog.findMany({
      where: {
        userId,
        action: {
          in: ['FILE_UPLOAD', 'MULTIPLE_FILE_UPLOAD']
        },
        ...(projectId ? {
          newData: {
            contains: `"projectId":"${projectId}"`
          }
        } : {})
      },
      select: {
        id: true,
        action: true,
        newData: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' },
      take: 10
    });
    
    const stats = {
      directory: directoryStats,
      userUploads: userUploadStats.reduce((acc, stat) => {
        acc[stat.action] = (stat._count as any)?.action || 0;
        return acc;
      }, {} as Record<string, number>),
      totalUserUploads: userUploadStats.reduce((sum, stat) => sum + ((stat._count as any)?.action || 0), 0),
      recentUploads,
      limits: {
        maxFileSize: {
          audio: config.upload.maxFileSize,
          image: config.upload.maxFileSize,
          document: config.upload.maxFileSize,
          general: config.upload.maxFileSize
        },
        maxFiles: {
          multiple: 10
        }
      }
    };
    
    sendSuccessResponse(res, stats, 'Upload statistics retrieved successfully');
  } catch (error) {
    logger.error('Failed to get upload statistics:', error);
    throw error;
  }
}));

// 清理过期文件（管理员功能）
router.post('/cleanup', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  
  // 检查管理员权限
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true }
  });
  
  if (!user || user.role !== 'ADMIN') {
    return sendErrorResponse(res, new ValidationError('Access denied'), 403);
  }
  
  try {
    // 获取过期时间（默认30天）
    const expirationDays = 30;
    const expirationDate = new Date();
    expirationDate.setDate(expirationDate.getDate() - expirationDays);
    
    // 查找需要清理的文件记录
    const expiredFiles = await prisma.auditLog.findMany({
      where: {
        action: {
          in: ['FILE_UPLOAD', 'MULTIPLE_FILE_UPLOAD']
        },
        createdAt: {
          lt: expirationDate
        }
      },
      select: {
        newData: true
      }
    });
    
    let cleanedCount = 0;
    let errors = [];
    
    // 清理文件
    for (const record of expiredFiles) {
      try {
        const details = JSON.parse(record.newData as string);
        if (details.files) {
          // 多文件上传
          for (const file of details.files) {
            const filePath = path.join(config.upload.directory, file.filename);
            await deleteFile(filePath);
            cleanedCount++;
          }
        } else if (details.filename) {
          // 单文件上传
          const filePath = path.join(config.upload.directory, details.filename);
          await deleteFile(filePath);
          cleanedCount++;
        }
      } catch (error) {
        errors.push({
          record: record.newData,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }
    
    // 记录清理日志
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'FILE_CLEANUP',
        resource: 'File',
        resourceId: 'cleanup-operation',
        newData: JSON.stringify({
          cleanedCount,
          errorCount: errors.length,
          expirationDays,
          errors: errors.slice(0, 10) // 只记录前10个错误
        }),
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      }
    });
    
    logger.info(`File cleanup completed: ${cleanedCount} files cleaned, ${errors.length} errors`);
    
    sendSuccessResponse(res, {
      cleanedCount,
      errorCount: errors.length,
      expirationDays,
      errors: errors.slice(0, 5) // 只返回前5个错误
    }, 'File cleanup completed successfully');
  } catch (error) {
    logger.error('File cleanup failed:', error);
    throw error;
  }
}));

export default router;