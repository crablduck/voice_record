import { PrismaClient } from '@prisma/client';

// 创建Prisma客户端实例
export const prisma = new PrismaClient({
  log: [
    {
      emit: 'event',
      level: 'query',
    },
    {
      emit: 'event',
      level: 'error',
    },
    {
      emit: 'event',
      level: 'info',
    },
    {
      emit: 'event',
      level: 'warn',
    },
  ],
});

// 监听Prisma事件
prisma.$on('query', (e) => {
  if (process.env.NODE_ENV === 'development') {
    console.log(`Query: ${e.query}`);
    console.log(`Params: ${e.params}`);
    console.log(`Duration: ${e.duration}ms`);
  }
});

prisma.$on('error', (e) => {
  console.error('Prisma Error:', e);
});

prisma.$on('info', (e) => {
  console.log('Prisma Info:', e.message);
});

prisma.$on('warn', (e) => {
  console.warn('Prisma Warning:', e.message);
});

// 数据库连接测试
export async function testDatabaseConnection(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('✅ Database connection successful');
    return true;
  } catch (error) {
    console.error('❌ Database connection failed:', error);
    return false;
  }
}

// 数据库健康检查
export async function getDatabaseHealth() {
  try {
    const startTime = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    const responseTime = Date.now() - startTime;
    
    return {
      status: 'healthy',
      responseTime: `${responseTime}ms`,
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    return {
      status: 'unhealthy',
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    };
  }
}

// 数据库统计信息
export async function getDatabaseStats() {
  try {
    const [users, projects, recordings, minutes, requirements] = await Promise.all([
      prisma.user.count(),
      prisma.project.count(),
      prisma.recording.count(),
      prisma.meetingMinutes.count(),
      prisma.requirement.count()
    ]);
    
    return {
      users,
      projects,
      recordings,
      meetingMinutes: minutes,
      requirements,
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    console.error('Failed to get database stats:', error);
    throw error;
  }
}

// 数据库清理函数
export async function cleanupDatabase() {
  try {
    console.log('Starting database cleanup...');
    
    // 清理过期的临时数据
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    
    // 清理已删除的录音记录
    const deletedRecordings = await prisma.recording.deleteMany({
      where: {
        status: 'DELETED',
        updatedAt: {
          lt: thirtyDaysAgo
        }
      }
    });
    
    // 清理审计日志（保留90天）
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const deletedLogs = await prisma.auditLog.deleteMany({
      where: {
        createdAt: {
          lt: ninetyDaysAgo
        }
      }
    });
    
    console.log(`Database cleanup completed:`);
    console.log(`  - Deleted recordings: ${deletedRecordings.count}`);
    console.log(`  - Deleted audit logs: ${deletedLogs.count}`);
    
    return {
      deletedRecordings: deletedRecordings.count,
      deletedLogs: deletedLogs.count
    };
  } catch (error) {
    console.error('Database cleanup failed:', error);
    throw error;
  }
}

// 优雅关闭数据库连接
export async function disconnectDatabase() {
  try {
    await prisma.$disconnect();
    console.log('✅ Database disconnected successfully');
  } catch (error) {
    console.error('❌ Error disconnecting from database:', error);
    throw error;
  }
}

// 数据库迁移状态检查
export async function checkMigrationStatus() {
  try {
    // 这里可以添加迁移状态检查逻辑
    // 目前返回基本信息
    return {
      status: 'up-to-date',
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    console.error('Failed to check migration status:', error);
    return {
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    };
  }
}