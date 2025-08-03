import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { Request } from 'express';
import { config } from '@/config';
import { logger } from '@/utils/logger';
import { AppError } from '@/middleware/errorHandler';

// 文件类型定义
export enum FileType {
  AUDIO = 'audio',
  IMAGE = 'image',
  DOCUMENT = 'document',
  OTHER = 'other'
}

// 支持的文件类型
const SUPPORTED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'audio/flac'
];

const SUPPORTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml'
];

const SUPPORTED_DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown'
];

// 文件信息接口
export interface FileInfo {
  originalName: string;
  filename: string;
  path: string;
  size: number;
  mimetype: string;
  type: FileType;
  url: string;
}

// 上传配置接口
export interface UploadConfig {
  destination: string;
  maxFileSize: number;
  allowedTypes: string[];
  generateFilename?: (req: Request, file: Express.Multer.File) => string;
}

// 文件类型检测
export function getFileType(mimetype: string): FileType {
  if (SUPPORTED_AUDIO_TYPES.includes(mimetype)) {
    return FileType.AUDIO;
  }
  if (SUPPORTED_IMAGE_TYPES.includes(mimetype)) {
    return FileType.IMAGE;
  }
  if (SUPPORTED_DOCUMENT_TYPES.includes(mimetype)) {
    return FileType.DOCUMENT;
  }
  return FileType.OTHER;
}

// 生成唯一文件名
export function generateUniqueFilename(originalName: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const ext = path.extname(originalName);
  const baseName = path.basename(originalName, ext)
    .replace(/[^a-zA-Z0-9\-_]/g, '_')
    .substring(0, 50);
  
  return `${timestamp}_${random}_${baseName}${ext}`;
}

// 创建上传目录
export async function ensureUploadDir(dirPath: string): Promise<void> {
  try {
    await fs.access(dirPath);
  } catch {
    await fs.mkdir(dirPath, { recursive: true });
    logger.info(`Created upload directory: ${dirPath}`);
  }
}

// 文件大小验证
export function validateFileSize(size: number, maxSize: number): boolean {
  return size <= maxSize;
}

// 文件类型验证
export function validateFileType(mimetype: string, allowedTypes: string[]): boolean {
  return allowedTypes.includes(mimetype);
}

// 创建Multer存储配置
export function createStorage(uploadConfig: UploadConfig): multer.StorageEngine {
  return multer.diskStorage({
    destination: async (req, file, cb) => {
      try {
        await ensureUploadDir(uploadConfig.destination);
        cb(null, uploadConfig.destination);
      } catch (error) {
        cb(error as Error, '');
      }
    },
    filename: (req, file, cb) => {
      try {
        const filename = uploadConfig.generateFilename
          ? uploadConfig.generateFilename(req, file)
          : generateUniqueFilename(file.originalname);
        cb(null, filename);
      } catch (error) {
        cb(error as Error, '');
      }
    }
  });
}

// 创建文件过滤器
export function createFileFilter(allowedTypes: string[]) {
  return (req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    if (validateFileType(file.mimetype, allowedTypes)) {
      cb(null, true);
    } else {
      cb(new AppError(`File type ${file.mimetype} is not allowed`, 400));
    }
  };
}

// 音频文件上传配置
export const audioUploadConfig: UploadConfig = {
  destination: path.join(config.upload.directory, 'audio'),
  maxFileSize: config.upload.maxFileSize,
  allowedTypes: SUPPORTED_AUDIO_TYPES,
  generateFilename: (req, file) => {
    const userId = (req as any).user?.id || 'anonymous';
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    return `audio_${userId}_${timestamp}${ext}`;
  }
};

// 图片文件上传配置
export const imageUploadConfig: UploadConfig = {
  destination: path.join(config.upload.directory, 'images'),
  maxFileSize: 5 * 1024 * 1024, // 5MB
  allowedTypes: SUPPORTED_IMAGE_TYPES,
  generateFilename: (req, file) => {
    const userId = (req as any).user?.id || 'anonymous';
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    return `image_${userId}_${timestamp}${ext}`;
  }
};

// 文档文件上传配置
export const documentUploadConfig: UploadConfig = {
  destination: path.join(config.upload.directory, 'documents'),
  maxFileSize: 10 * 1024 * 1024, // 10MB
  allowedTypes: SUPPORTED_DOCUMENT_TYPES,
  generateFilename: (req, file) => {
    const userId = (req as any).user?.id || 'anonymous';
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    return `doc_${userId}_${timestamp}${ext}`;
  }
};

// 创建音频上传中间件
export const audioUpload = multer({
  storage: createStorage(audioUploadConfig),
  fileFilter: createFileFilter(audioUploadConfig.allowedTypes),
  limits: {
    fileSize: audioUploadConfig.maxFileSize,
    files: 1
  }
});

// 创建图片上传中间件
export const imageUpload = multer({
  storage: createStorage(imageUploadConfig),
  fileFilter: createFileFilter(imageUploadConfig.allowedTypes),
  limits: {
    fileSize: imageUploadConfig.maxFileSize,
    files: 5
  }
});

// 创建文档上传中间件
export const documentUpload = multer({
  storage: createStorage(documentUploadConfig),
  fileFilter: createFileFilter(documentUploadConfig.allowedTypes),
  limits: {
    fileSize: documentUploadConfig.maxFileSize,
    files: 3
  }
});

// 通用上传中间件
export const generalUpload = multer({
  storage: createStorage({
    destination: path.join(config.upload.directory, 'general'),
    maxFileSize: config.upload.maxFileSize,
    allowedTypes: [...SUPPORTED_AUDIO_TYPES, ...SUPPORTED_IMAGE_TYPES, ...SUPPORTED_DOCUMENT_TYPES]
  }),
  fileFilter: createFileFilter([
    ...SUPPORTED_AUDIO_TYPES,
    ...SUPPORTED_IMAGE_TYPES,
    ...SUPPORTED_DOCUMENT_TYPES
  ]),
  limits: {
    fileSize: config.upload.maxFileSize,
    files: 10
  }
});

// 文件信息处理
export function processFileInfo(file: Express.Multer.File, baseUrl: string): FileInfo {
  const fileType = getFileType(file.mimetype);
  const relativePath = path.relative(config.upload.directory, file.path);
  const url = `${baseUrl}/uploads/${relativePath.replace(/\\/g, '/')}`;
  
  return {
    originalName: file.originalname,
    filename: file.filename,
    path: file.path,
    size: file.size,
    mimetype: file.mimetype,
    type: fileType,
    url
  };
}

// 批量处理文件信息
export function processMultipleFiles(files: Express.Multer.File[], baseUrl: string): FileInfo[] {
  return files.map(file => processFileInfo(file, baseUrl));
}

// 删除文件
export async function deleteFile(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
    logger.info(`File deleted: ${filePath}`);
  } catch (error) {
    if ((error as any).code !== 'ENOENT') {
      logger.error(`Failed to delete file ${filePath}:`, error);
      throw error;
    }
  }
}

// 批量删除文件
export async function deleteMultipleFiles(filePaths: string[]): Promise<void> {
  const deletePromises = filePaths.map(filePath => deleteFile(filePath));
  await Promise.allSettled(deletePromises);
}

// 获取文件信息
export async function getFileInfo(filePath: string): Promise<{ size: number; mtime: Date } | null> {
  try {
    const stats = await fs.stat(filePath);
    return {
      size: stats.size,
      mtime: stats.mtime
    };
  } catch (error) {
    if ((error as any).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

// 清理过期文件
export async function cleanupExpiredFiles(directory: string, maxAge: number): Promise<number> {
  try {
    const files = await fs.readdir(directory);
    const now = Date.now();
    let deletedCount = 0;
    
    for (const file of files) {
      const filePath = path.join(directory, file);
      const fileInfo = await getFileInfo(filePath);
      
      if (fileInfo && (now - fileInfo.mtime.getTime()) > maxAge) {
        await deleteFile(filePath);
        deletedCount++;
      }
    }
    
    logger.info(`Cleaned up ${deletedCount} expired files from ${directory}`);
    return deletedCount;
  } catch (error) {
    logger.error(`Failed to cleanup expired files in ${directory}:`, error);
    return 0;
  }
}

// 获取目录大小
export async function getDirectorySize(directory: string): Promise<number> {
  try {
    const files = await fs.readdir(directory);
    let totalSize = 0;
    
    for (const file of files) {
      const filePath = path.join(directory, file);
      const fileInfo = await getFileInfo(filePath);
      if (fileInfo) {
        totalSize += fileInfo.size;
      }
    }
    
    return totalSize;
  } catch (error) {
    logger.error(`Failed to get directory size for ${directory}:`, error);
    return 0;
  }
}

// 格式化文件大小
export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;
  
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  
  return `${size.toFixed(2)} ${units[unitIndex]}`;
}

// 验证音频文件
export async function validateAudioFile(filePath: string): Promise<boolean> {
  try {
    // 这里可以添加更详细的音频文件验证逻辑
    // 例如使用 ffprobe 检查音频文件的有效性
    const fileInfo = await getFileInfo(filePath);
    return fileInfo !== null && fileInfo.size > 0;
  } catch (error) {
    logger.error(`Failed to validate audio file ${filePath}:`, error);
    return false;
  }
}

// 上传服务类
export class UploadService {
  // 初始化上传目录
  static async initialize(): Promise<void> {
    const directories = [
      config.upload.directory,
      path.join(config.upload.directory, 'audio'),
      path.join(config.upload.directory, 'images'),
      path.join(config.upload.directory, 'documents'),
      path.join(config.upload.directory, 'general')
    ];
    
    for (const dir of directories) {
      await ensureUploadDir(dir);
    }
    
    logger.info('Upload service initialized');
  }
  
  // 获取上传统计信息
  static async getUploadStats(): Promise<{
    totalFiles: number;
    totalSize: number;
    audioFiles: number;
    audioSize: number;
    imageFiles: number;
    imageSize: number;
    documentFiles: number;
    documentSize: number;
  }> {
    const audioDir = path.join(config.upload.directory, 'audio');
    const imageDir = path.join(config.upload.directory, 'images');
    const documentDir = path.join(config.upload.directory, 'documents');
    
    const [audioFiles, audioSize] = await this.getDirectoryStats(audioDir);
    const [imageFiles, imageSize] = await this.getDirectoryStats(imageDir);
    const [documentFiles, documentSize] = await this.getDirectoryStats(documentDir);
    
    return {
      totalFiles: audioFiles + imageFiles + documentFiles,
      totalSize: audioSize + imageSize + documentSize,
      audioFiles,
      audioSize,
      imageFiles,
      imageSize,
      documentFiles,
      documentSize
    };
  }
  
  // 获取目录统计信息
  private static async getDirectoryStats(directory: string): Promise<[number, number]> {
    try {
      const files = await fs.readdir(directory);
      let totalSize = 0;
      
      for (const file of files) {
        const filePath = path.join(directory, file);
        const fileInfo = await getFileInfo(filePath);
        if (fileInfo) {
          totalSize += fileInfo.size;
        }
      }
      
      return [files.length, totalSize];
    } catch (error) {
      return [0, 0];
    }
  }
  
  // 清理过期文件
  static async cleanupExpiredFiles(): Promise<void> {
    const maxAge = config.upload.cleanupAge;
    const directories = [
      path.join(config.upload.directory, 'audio'),
      path.join(config.upload.directory, 'images'),
      path.join(config.upload.directory, 'documents'),
      path.join(config.upload.directory, 'general')
    ];
    
    for (const dir of directories) {
      await cleanupExpiredFiles(dir, maxAge);
    }
  }
}