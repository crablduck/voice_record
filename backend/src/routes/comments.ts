import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@/utils/database';
import { logger } from '@/utils/logger';
import { asyncHandler, sendSuccessResponse, sendPaginatedResponse, ValidationError, NotFoundError } from '@/middleware/errorHandler';
import { authMiddleware, checkProjectAccess } from '@/middleware/auth';
import { getWebSocketService } from '@/services/websocket';

const router = Router();

// 验证模式
const createCommentSchema = z.object({
  content: z.string().min(1, 'Content is required').max(2000, 'Content too long'),
  recordingId: z.string().uuid().optional(),
  minutesId: z.string().uuid().optional(),
  requirementId: z.string().uuid().optional(),
  parentId: z.string().uuid().optional(),
  mentions: z.array(z.string().uuid()).optional()
}).refine(
  (data) => {
    const resourceCount = [data.recordingId, data.minutesId, data.requirementId].filter(Boolean).length;
    return resourceCount === 1;
  },
  {
    message: 'Exactly one resource (recordingId, minutesId, or requirementId) must be provided'
  }
);

const updateCommentSchema = z.object({
  content: z.string().min(1, 'Content is required').max(2000, 'Content too long')
});

const querySchema = z.object({
  page: z.string().transform(val => parseInt(val) || 1).optional(),
  limit: z.string().transform(val => Math.min(parseInt(val) || 10, 100)).optional(),
  recordingId: z.string().uuid().optional(),
  minutesId: z.string().uuid().optional(),
  requirementId: z.string().uuid().optional(),
  parentId: z.string().uuid().optional(),
  sortBy: z.enum(['createdAt', 'updatedAt']).default('createdAt').optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc').optional(),
  includeReplies: z.string().transform(val => val === 'true').default(true).optional()
});

// 获取评论列表
router.get('/', authMiddleware, asyncHandler(async (req, res) => {
  const {
    page = 1,
    limit = 10,
    recordingId,
    minutesId,
    requirementId,
    parentId,
    sortBy = 'createdAt',
    sortOrder = 'asc',
    includeReplies = true
  } = querySchema.parse(req.query);
  
  const skip = (page - 1) * limit;
  const userId = req.user!.id;
  
  // 构建查询条件
  const where: any = {};
  
  // 验证资源访问权限并构建查询条件
  if (recordingId) {
    const recording = await prisma.recording.findFirst({
      where: {
        id: recordingId,
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      }
    });
    
    if (!recording) {
      throw new NotFoundError('Recording not found or access denied');
    }
    
    where.recordingId = recordingId;
  }
  
  if (minutesId) {
    const minutes = await prisma.meetingMinutes.findFirst({
      where: {
        id: minutesId,
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      }
    });
    
    if (!minutes) {
      throw new NotFoundError('Meeting minutes not found or access denied');
    }
    
    where.minutesId = minutesId;
  }
  
  if (requirementId) {
    const requirement = await prisma.requirement.findFirst({
      where: {
        id: requirementId,
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      }
    });
    
    if (!requirement) {
      throw new NotFoundError('Requirement not found or access denied');
    }
    
    where.requirementId = requirementId;
  }
  
  if (parentId !== undefined) {
    where.parentId = parentId;
  }
  
  // 如果不包含回复，只获取顶级评论
  if (!includeReplies && !parentId) {
    where.parentId = null;
  }
  
  // 获取评论列表
  const [comments, total] = await Promise.all([
    prisma.comment.findMany({
      where,
      select: {
        id: true,
        content: true,
        createdAt: true,
        updatedAt: true,
        parentId: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        mentions: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        _count: {
          select: {
            replies: true
          }
        },
        ...(includeReplies ? {
          replies: {
            select: {
              id: true,
              content: true,
              createdAt: true,
              updatedAt: true,
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true
                }
              },
              mentions: {
                select: {
                  id: true,
                  name: true,
                  email: true
                }
              }
            },
            orderBy: { createdAt: 'asc' },
            take: 5 // 限制回复数量
          }
        } : {})
      },
      orderBy: { [sortBy]: sortOrder },
      skip,
      take: limit
    }),
    prisma.comment.count({ where })
  ]);
  
  sendPaginatedResponse(res, comments, total, page, limit, 'Comments retrieved successfully');
}));

// 创建评论
router.post('/', authMiddleware, asyncHandler(async (req, res) => {
  const validatedData = createCommentSchema.parse(req.body);
  const { content, recordingId, minutesId, requirementId, parentId, mentions } = validatedData;
  const userId = req.user!.id;
  
  let projectId: string;
  let resourceType: string;
  let resourceTitle: string;
  
  // 验证资源访问权限并获取项目信息
  if (recordingId) {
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
        title: true,
        projectId: true
      }
    });
    
    if (!recording) {
      throw new NotFoundError('Recording not found or access denied');
    }
    
    projectId = recording.projectId;
    resourceType = 'recording';
    resourceTitle = recording.title;
  } else if (minutesId) {
    const minutes = await prisma.meetingMinutes.findFirst({
      where: {
        id: minutesId,
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      },
      select: {
        title: true,
        projectId: true
      }
    });
    
    if (!minutes) {
      throw new NotFoundError('Meeting minutes not found or access denied');
    }
    
    projectId = minutes.projectId;
    resourceType = 'minutes';
    resourceTitle = minutes.title;
  } else if (requirementId) {
    const requirement = await prisma.requirement.findFirst({
      where: {
        id: requirementId,
        project: {
          OR: [
            { ownerId: userId },
            { members: { some: { userId } } }
          ]
        }
      },
      select: {
        title: true,
        projectId: true
      }
    });
    
    if (!requirement) {
      throw new NotFoundError('Requirement not found or access denied');
    }
    
    projectId = requirement.projectId;
    resourceType = 'requirement';
    resourceTitle = requirement.title;
  } else {
    throw new ValidationError('Resource ID is required');
  }
  
  // 如果是回复，验证父评论是否存在且属于同一资源
  if (parentId) {
    const parentComment = await prisma.comment.findFirst({
      where: {
        id: parentId,
        OR: [
          { recordingId },
          { minutesId },
          { requirementId }
        ]
      }
    });
    
    if (!parentComment) {
      throw new NotFoundError('Parent comment not found or does not belong to the same resource');
    }
  }
  
  // 验证提及的用户是否是项目成员
  if (mentions && mentions.length > 0) {
    const projectMembers = await prisma.project.findFirst({
      where: {
        id: projectId,
        OR: [
          { ownerId: { in: mentions } },
          { members: { some: { userId: { in: mentions } } } }
        ]
      },
      select: {
        ownerId: true,
        members: {
          select: {
            userId: true
          }
        }
      }
    });
    
    const allMemberIds = [projectMembers?.ownerId, ...(projectMembers?.members.map(m => m.userId) || [])];
    const invalidMentions = mentions.filter(id => !allMemberIds.includes(id));
    
    if (invalidMentions.length > 0) {
      throw new ValidationError('Some mentioned users are not project members');
    }
  }
  
  // 创建评论
  const comment = await prisma.comment.create({
    data: {
      content,
      userId,
      recordingId,
      minutesId,
      requirementId,
      parentId,
      mentions: mentions ? {
        connect: mentions.map(id => ({ id }))
      } : undefined
    },
    select: {
      id: true,
      content: true,
      createdAt: true,
      updatedAt: true,
      parentId: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      mentions: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'COMMENT_CREATE',
      resource: 'Comment',
      resourceId: comment.id,
      newData: JSON.stringify({
        resourceType,
        resourceTitle,
        isReply: !!parentId,
        mentionsCount: mentions?.length || 0
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  try {
    const webSocketService = getWebSocketService();
    webSocketService.emitProjectUpdate(projectId, {
      type: 'comment_created',
      comment,
      resourceType,
      resourceTitle,
      createdBy: req.user!.name
    });
  } catch (error) {
    logger.warn('Failed to send WebSocket notification:', error);
  }
  
  logger.info(`Comment created on ${resourceType}: ${resourceTitle} by ${req.user!.email}`);
  
  sendSuccessResponse(res, comment, 'Comment created successfully', 201);
}));

// 获取单个评论详情
router.get('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  const comment = await prisma.comment.findFirst({
    where: {
      id,
      OR: [
        {
          recording: {
            project: {
              OR: [
                { ownerId: userId },
                { members: { some: { userId } } }
              ]
            }
          }
        },
        {
          meetingMinutes: {
            project: {
              OR: [
                { ownerId: userId },
                { members: { some: { userId } } }
              ]
            }
          }
        },
        {
          requirement: {
            project: {
              OR: [
                { ownerId: userId },
                { members: { some: { userId } } }
              ]
            }
          }
        }
      ]
    },
    select: {
      id: true,
      content: true,
      createdAt: true,
      updatedAt: true,
      parentId: true,
      recordingId: true,
      minutesId: true,
      requirementId: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      mentions: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      parent: {
        select: {
          id: true,
          content: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        }
      },
      replies: {
        select: {
          id: true,
          content: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          mentions: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        },
        orderBy: { createdAt: 'asc' }
      },
      recording: {
        select: {
          id: true,
          title: true
        }
      },
      meetingMinutes: {
        select: {
          id: true,
          title: true
        }
      },
      requirement: {
        select: {
          id: true,
          title: true
        }
      }
    }
  });
  
  if (!comment) {
    throw new NotFoundError('Comment not found or access denied');
  }
  
  sendSuccessResponse(res, comment, 'Comment details retrieved successfully');
}));

// 更新评论
router.put('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const validatedData = updateCommentSchema.parse(req.body);
  const { content } = validatedData;
  const userId = req.user!.id;
  
  // 验证评论所有权
  const existingComment = await prisma.comment.findFirst({
    where: {
      id,
      userId
    },
    select: {
      id: true,
      content: true,
      recordingId: true,
      minutesId: true,
      requirementId: true,
      recording: {
        select: {
          title: true,
          projectId: true
        }
      },
      meetingMinutes: {
        select: {
          title: true,
          projectId: true
        }
      },
      requirement: {
        select: {
          title: true,
          projectId: true
        }
      }
    }
  });
  
  if (!existingComment) {
    throw new NotFoundError('Comment not found or access denied');
  }
  
  // 更新评论
  const updatedComment = await prisma.comment.update({
    where: { id },
    data: { content },
    select: {
      id: true,
      content: true,
      createdAt: true,
      updatedAt: true,
      parentId: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      mentions: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
  
  // 获取项目ID和资源信息
  const projectId = existingComment.recording?.projectId || 
                   existingComment.meetingMinutes?.projectId || 
                   existingComment.requirement?.projectId;
  
  const resourceType = existingComment.recordingId ? 'recording' :
                      existingComment.minutesId ? 'minutes' : 'requirement';
  
  const resourceTitle = existingComment.recording?.title ||
                       existingComment.meetingMinutes?.title ||
                       existingComment.requirement?.title;
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'COMMENT_UPDATE',
      resource: 'Comment',
      resourceId: id,
      newData: JSON.stringify({
        resourceType,
        resourceTitle,
        oldContent: existingComment.content,
        newContent: content
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  // 通知项目成员
  if (projectId) {
    try {
      const webSocketService = getWebSocketService();
      webSocketService.emitProjectUpdate(projectId, {
        type: 'comment_updated',
        comment: updatedComment,
        resourceType,
        resourceTitle,
        updatedBy: req.user!.name
      });
    } catch (error) {
      logger.warn('Failed to send WebSocket notification:', error);
    }
  }
  
  logger.info(`Comment updated on ${resourceType}: ${resourceTitle} by ${req.user!.email}`);
  
  sendSuccessResponse(res, updatedComment, 'Comment updated successfully');
}));

// 删除评论
router.delete('/:id', authMiddleware, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.user!.id;
  
  // 验证评论所有权或项目管理权限
  const comment = await prisma.comment.findFirst({
    where: {
      id,
      OR: [
        { userId }, // 评论作者
        {
          recording: {
            project: {
              ownerId: userId // 项目所有者
            }
          }
        },
        {
          meetingMinutes: {
            project: {
              ownerId: userId
            }
          }
        },
        {
          requirement: {
            project: {
              ownerId: userId
            }
          }
        }
      ]
    },
    select: {
      id: true,
      content: true,
      recordingId: true,
      minutesId: true,
      requirementId: true,
      recording: {
        select: {
          title: true,
          projectId: true
        }
      },
      meetingMinutes: {
        select: {
          title: true,
          projectId: true
        }
      },
      requirement: {
        select: {
          title: true,
          projectId: true
        }
      },
      _count: {
        select: {
          replies: true
        }
      }
    }
  });
  
  if (!comment) {
    throw new NotFoundError('Comment not found or access denied');
  }
  
  // 删除评论及其回复
  await prisma.$transaction(async (tx) => {
    // 删除所有回复
    await tx.comment.deleteMany({
      where: { parentId: id }
    });
    
    // 删除评论本身
    await tx.comment.delete({
      where: { id }
    });
  });
  
  // 获取项目ID和资源信息
  const projectId = comment.recording?.projectId || 
                   comment.meetingMinutes?.projectId || 
                   comment.requirement?.projectId;
  
  const resourceType = comment.recordingId ? 'recording' :
                      comment.minutesId ? 'minutes' : 'requirement';
  
  const resourceTitle = comment.recording?.title ||
                       comment.meetingMinutes?.title ||
                       comment.requirement?.title;
  
  // 记录审计日志
  await prisma.auditLog.create({
    data: {
      userId,
      action: 'COMMENT_DELETE',
      resource: 'Comment',
      resourceId: id,
      newData: JSON.stringify({
        resourceType,
        resourceTitle,
        content: comment.content,
        repliesCount: comment._count.replies
      }),
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    }
  });
  
  logger.info(`Comment deleted on ${resourceType}: ${resourceTitle} by ${req.user!.email}`);
  
  sendSuccessResponse(res, null, 'Comment deleted successfully');
}));

// 获取评论统计信息
router.get('/stats/overview', authMiddleware, asyncHandler(async (req, res) => {
  const userId = req.user!.id;
  const { projectId, resourceType, resourceId } = req.query;
  
  // 构建基础查询条件
  const baseWhere: any = {
    OR: [
      {
        recording: {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      },
      {
        meetingMinutes: {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      },
      {
        requirement: {
          project: {
            OR: [
              { ownerId: userId },
              { members: { some: { userId } } }
            ]
          }
        }
      }
    ]
  };
  
  // 添加项目过滤
  if (projectId) {
    baseWhere.OR = baseWhere.OR.map((condition: any) => {
      if (condition.recording) {
        condition.recording.projectId = projectId;
      }
      if (condition.meetingMinutes) {
        condition.meetingMinutes.projectId = projectId;
      }
      if (condition.requirement) {
        condition.requirement.projectId = projectId;
      }
      return condition;
    });
  }
  
  // 添加资源类型过滤
  if (resourceType && resourceId) {
    const resourceWhere: any = {};
    if (resourceType === 'recording') {
      resourceWhere.recordingId = resourceId;
    } else if (resourceType === 'minutes') {
      resourceWhere.minutesId = resourceId;
    } else if (resourceType === 'requirement') {
      resourceWhere.requirementId = resourceId;
    }
    Object.assign(baseWhere, resourceWhere);
  }
  
  // 获取统计数据
  const [totalComments, topLevelComments, repliesCount, myComments, recentComments] = await Promise.all([
    prisma.comment.count({ where: baseWhere }),
    
    prisma.comment.count({
      where: {
        ...baseWhere,
        parentId: null
      }
    }),
    
    prisma.comment.count({
      where: {
        ...baseWhere,
        parentId: { not: null }
      }
    }),
    
    prisma.comment.count({
      where: {
        ...baseWhere,
        userId
      }
    }),
    
    prisma.comment.findMany({
      where: baseWhere,
      select: {
        id: true,
        content: true,
        createdAt: true,
        user: {
          select: {
            name: true,
            email: true
          }
        },
        recording: {
          select: {
            id: true,
            title: true
          }
        },
        meetingMinutes: {
          select: {
            id: true,
            title: true
          }
        },
        requirement: {
          select: {
            id: true,
            title: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 10
    })
  ]);
  
  const stats = {
    totalComments,
    topLevelComments,
    repliesCount,
    myComments,
    averageRepliesPerComment: topLevelComments > 0 ? repliesCount / topLevelComments : 0,
    recentComments
  };
  
  sendSuccessResponse(res, stats, 'Comment statistics retrieved successfully');
}));

export default router;