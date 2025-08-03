import {
  Project,
  Recording,
  MeetingMinutes,
  Requirement,
  RequirementChange,
  TimelineEvent,
  Milestone,
  Comment
} from '../types';

// 生成ID的辅助函数
const generateId = () => {
  return Math.random().toString(36).substr(2, 9);
};

// 模拟项目数据
export const mockProjects: Project[] = [
  {
    id: 'proj_001',
    name: '电商平台重构项目',
    description: '对现有电商平台进行全面重构，提升用户体验和系统性能',
    status: 'active',
    color: '#3b82f6',
    tags: ['重构', '电商', '前端'],
    members: [
      { id: 'member_001', name: '张三', email: 'zhangsan@example.com', role: 'owner' },
      { id: 'member_002', name: '李四', email: 'lisi@example.com', role: 'admin' },
      { id: 'member_003', name: '王五', email: 'wangwu@example.com', role: 'member' }
    ],
    createdAt: new Date('2024-01-15'),
    updatedAt: new Date('2024-01-20')
  },
  {
    id: 'proj_002',
    name: 'AI智能客服系统',
    description: '开发基于大语言模型的智能客服系统，提升客户服务效率',
    status: 'active',
    color: '#10b981',
    tags: ['AI', '客服', '自然语言处理'],
    members: [
      { id: 'member_004', name: '赵六', email: 'zhaoliu@example.com', role: 'owner' },
      { id: 'member_005', name: '钱七', email: 'qianqi@example.com', role: 'admin' },
      { id: 'member_006', name: '孙八', email: 'sunba@example.com', role: 'member' }
    ],
    createdAt: new Date('2024-01-10'),
    updatedAt: new Date('2024-01-18')
  },
  {
    id: 'proj_003',
    name: '移动端APP开发',
    description: '开发跨平台移动应用，支持iOS和Android系统',
    status: 'completed',
    color: '#f59e0b',
    tags: ['移动端', '跨平台', 'React Native'],
    members: [
      { id: 'member_007', name: '周九', email: 'zhoujiu@example.com', role: 'owner' },
      { id: 'member_008', name: '吴十', email: 'wushi@example.com', role: 'member' }
    ],
    createdAt: new Date('2023-12-01'),
    updatedAt: new Date('2024-01-05')
  }
];

// 模拟录音数据
export const mockRecordings: Recording[] = [
  {
    id: 'rec_001',
    projectId: 'proj_001',
    title: '需求评审会议',
    fileUrl: 'https://example.com/recordings/rec_001.mp3',
    duration: 3600, // 60分钟
    status: 'completed',
    tags: ['需求评审', '产品'],
    meetingType: 'requirement_review',
    createdAt: new Date('2024-01-20T10:00:00'),
    updatedAt: new Date('2024-01-20T11:00:00')
  },
  {
    id: 'rec_002',
    projectId: 'proj_001',
    title: '技术方案讨论',
    fileUrl: 'https://example.com/recordings/rec_002.mp3',
    duration: 2700, // 45分钟
    status: 'completed',
    tags: ['技术方案', '架构'],
    meetingType: 'technical_discussion',
    createdAt: new Date('2024-01-18T14:00:00'),
    updatedAt: new Date('2024-01-18T14:45:00')
  },
  {
    id: 'rec_003',
    projectId: 'proj_002',
    title: 'AI模型训练进展汇报',
    fileUrl: 'https://example.com/recordings/rec_003.mp3',
    duration: 1800, // 30分钟
    status: 'completed',
    tags: ['AI', '模型训练'],
    meetingType: 'progress_report',
    createdAt: new Date('2024-01-17T16:00:00'),
    updatedAt: new Date('2024-01-17T16:30:00')
  },
  {
    id: 'rec_004',
    projectId: 'proj_002',
    title: '客服系统需求分析',
    fileUrl: 'https://example.com/recordings/rec_004.mp3',
    duration: 4200, // 70分钟
    status: 'processing',
    tags: ['需求分析', '客服'],
    meetingType: 'requirement_analysis',
    createdAt: new Date('2024-01-19T09:00:00'),
    updatedAt: new Date('2024-01-19T10:10:00')
  }
];

// 模拟评论数据
const mockComments: Comment[] = [
  {
    id: 'comment_001',
    author: '张三',
    content: '这个需求描述很清晰，建议增加一些边界条件的说明',
    position: 10,
    resolved: false,
    createdAt: new Date('2024-01-20T11:30:00')
  },
  {
    id: 'comment_002',
    author: '李四',
    content: '技术实现方案需要考虑性能优化',
    position: 15,
    resolved: false,
    createdAt: new Date('2024-01-20T12:00:00')
  }
];

// 模拟会议纪要数据
export const mockMeetingMinutes: MeetingMinutes[] = [
  {
    id: 'minutes_001',
    projectId: 'proj_001',
    recordingId: 'rec_001',
    title: '需求评审会议纪要',
    summary: '电商平台重构项目需求评审，确定技术栈和性能指标',
    content: `# 需求评审会议纪要

## 会议基本信息
- **会议时间**: 2024年1月20日 10:00-11:00
- **参会人员**: 张三(产品经理)、李四(技术负责人)、王五(UI设计师)
- **会议主题**: 电商平台重构项目需求评审

## 主要讨论内容

### 1. 用户界面重构需求
- 采用响应式设计，支持多端适配
- 优化购物车和结算流程
- 增加个性化推荐功能

### 2. 后端架构优化
- 微服务架构改造
- 数据库性能优化
- 缓存策略调整

### 3. 性能指标要求
- 页面加载时间 < 2秒
- 并发用户数支持 10000+
- 系统可用性 99.9%

## 决策事项
1. 确认采用React + TypeScript技术栈
2. 数据库迁移到PostgreSQL
3. 引入Redis缓存

## 后续行动
- [ ] 李四负责技术方案详细设计 (截止时间: 1月25日)
- [ ] 王五完成UI原型设计 (截止时间: 1月22日)
- [ ] 张三整理详细需求文档 (截止时间: 1月21日)`,
    aiGeneratedContent: `# 需求评审会议纪要

## 会议基本信息
- **会议时间**: 2024年1月20日 10:00-11:00
- **参会人员**: 张三(产品经理)、李四(技术负责人)、王五(UI设计师)
- **会议主题**: 电商平台重构项目需求评审

## 主要讨论内容

### 1. 用户界面重构需求
- 采用响应式设计，支持多端适配
- 优化购物车和结算流程
- 增加个性化推荐功能

### 2. 后端架构优化
- 微服务架构改造
- 数据库性能优化
- 缓存策略调整

### 3. 性能指标要求
- 页面加载时间 < 2秒
- 并发用户数支持 10000+
- 系统可用性 99.9%

## 决策事项
1. 确认采用React + TypeScript技术栈
2. 数据库迁移到PostgreSQL
3. 引入Redis缓存

## 后续行动
- [ ] 李四负责技术方案详细设计 (截止时间: 1月25日)
- [ ] 王五完成UI原型设计 (截止时间: 1月22日)
- [ ] 张三整理详细需求文档 (截止时间: 1月21日)`,
    editedContent: `# 需求评审会议纪要

## 会议基本信息
- **会议时间**: 2024年1月20日 10:00-11:00
- **参会人员**: 张三(产品经理)、李四(技术负责人)、王五(UI设计师)
- **会议主题**: 电商平台重构项目需求评审

## 主要讨论内容

### 1. 用户界面重构需求
- 采用响应式设计，支持多端适配
- 优化购物车和结算流程
- 增加个性化推荐功能

### 2. 后端架构优化
- 微服务架构改造
- 数据库性能优化
- 缓存策略调整

### 3. 性能指标要求
- 页面加载时间 < 2秒
- 并发用户数支持 10000+
- 系统可用性 99.9%

## 决策事项
1. 确认采用React + TypeScript技术栈
2. 数据库迁移到PostgreSQL
3. 引入Redis缓存

## 后续行动
- [ ] 李四负责技术方案详细设计 (截止时间: 1月25日)
- [ ] 王五完成UI原型设计 (截止时间: 1月22日)
- [ ] 张三整理详细需求文档 (截止时间: 1月21日)`,
    status: 'published',
    tags: ['需求评审', '技术栈', '性能指标'],
    requirements: [],
    comments: mockComments,
    versions: [
      {
        id: 'version_001',
        content: '初始AI生成版本',
        summary: 'AI生成版本',
        createdAt: new Date('2024-01-20T11:15:00'),
        createdBy: 'AI助手',
        author: 'AI助手',
        changes: [],
        comments: []
      },
      {
        id: 'version_002',
        content: '手动修正版本',
        summary: '手动编辑版本',
        createdAt: new Date('2024-01-20T11:45:00'),
        createdBy: '张三',
        author: '张三',
        changes: [],
        comments: []
      }
    ],
    createdAt: new Date('2024-01-20T11:15:00'),
    updatedAt: new Date('2024-01-20T11:45:00')
  },
  {
    id: 'minutes_002',
    projectId: 'proj_001',
    recordingId: 'rec_002',
    title: '技术方案讨论纪要',
    summary: '电商平台技术架构方案讨论，确定前后端技术栈和微服务架构',
    content: `# 技术方案讨论纪要

## 会议基本信息
- **会议时间**: 2024年1月18日 14:00-14:45
- **参会人员**: 李四(技术负责人)、赵六(后端工程师)、钱七(前端工程师)
- **会议主题**: 电商平台技术架构方案讨论

## 技术选型

### 前端技术栈
- React 18 + TypeScript
- Vite 构建工具
- Tailwind CSS 样式框架
- Zustand 状态管理

### 后端技术栈
- Node.js + Express
- PostgreSQL 数据库
- Redis 缓存
- Docker 容器化部署

## 架构设计

### 微服务拆分
1. 用户服务 (User Service)
2. 商品服务 (Product Service)
3. 订单服务 (Order Service)
4. 支付服务 (Payment Service)

### API设计
- RESTful API 规范
- GraphQL 查询优化
- JWT 身份认证

## 性能优化策略
- CDN 静态资源加速
- 数据库索引优化
- 接口响应缓存
- 图片懒加载

## 风险评估
- 数据迁移风险: 中等
- 技术学习成本: 低
- 开发周期: 3个月

## 下一步计划
- [ ] 搭建开发环境 (李四, 1月19日)
- [ ] 数据库设计 (赵六, 1月22日)
- [ ] 前端组件库搭建 (钱七, 1月20日)`,
    aiGeneratedContent: `# 技术方案讨论纪要

## 会议基本信息
- **会议时间**: 2024年1月18日 14:00-14:45
- **参会人员**: 李四(技术负责人)、赵六(后端工程师)、钱七(前端工程师)
- **会议主题**: 电商平台技术架构方案讨论

## 技术选型

### 前端技术栈
- React 18 + TypeScript
- Vite 构建工具
- Tailwind CSS 样式框架
- Zustand 状态管理

### 后端技术栈
- Node.js + Express
- PostgreSQL 数据库
- Redis 缓存
- Docker 容器化部署

## 架构设计

### 微服务拆分
1. 用户服务 (User Service)
2. 商品服务 (Product Service)
3. 订单服务 (Order Service)
4. 支付服务 (Payment Service)

### API设计
- RESTful API 规范
- GraphQL 查询优化
- JWT 身份认证

## 性能优化策略
- CDN 静态资源加速
- 数据库索引优化
- 接口响应缓存
- 图片懒加载

## 风险评估
- 数据迁移风险: 中等
- 技术学习成本: 低
- 开发周期: 3个月

## 下一步计划
- [ ] 搭建开发环境 (李四, 1月19日)
- [ ] 数据库设计 (赵六, 1月22日)
- [ ] 前端组件库搭建 (钱七, 1月20日)`,
    editedContent: `# 技术方案讨论纪要

## 会议基本信息
- **会议时间**: 2024年1月18日 14:00-14:45
- **参会人员**: 李四(技术负责人)、赵六(后端工程师)、钱七(前端工程师)
- **会议主题**: 电商平台技术架构方案讨论

## 技术选型

### 前端技术栈
- React 18 + TypeScript
- Vite 构建工具
- Tailwind CSS 样式框架
- Zustand 状态管理

### 后端技术栈
- Node.js + Express
- PostgreSQL 数据库
- Redis 缓存
- Docker 容器化部署

## 架构设计

### 微服务拆分
1. 用户服务 (User Service)
2. 商品服务 (Product Service)
3. 订单服务 (Order Service)
4. 支付服务 (Payment Service)

### API设计
- RESTful API 规范
- GraphQL 查询优化
- JWT 身份认证

## 性能优化策略
- CDN 静态资源加速
- 数据库索引优化
- 接口响应缓存
- 图片懒加载

## 风险评估
- 数据迁移风险: 中等
- 技术学习成本: 低
- 开发周期: 3个月

## 下一步计划
- [ ] 搭建开发环境 (李四, 1月19日)
- [ ] 数据库设计 (赵六, 1月22日)
- [ ] 前端组件库搭建 (钱七, 1月20日)`,
    status: 'published',
    tags: ['技术方案', '架构设计', '微服务'],
    requirements: [],
    comments: [],
    versions: [
      {
        id: 'version_003',
        content: 'AI生成的技术方案',
        summary: 'AI生成版本',
        createdAt: new Date('2024-01-18T15:00:00'),
        createdBy: 'AI助手',
        author: 'AI助手',
        changes: [],
        comments: []
      }
    ],
    createdAt: new Date('2024-01-18T15:00:00'),
    updatedAt: new Date('2024-01-18T15:00:00')
  },
  {
    id: 'minutes_003',
    projectId: 'proj_002',
    recordingId: 'rec_003',
    title: 'AI模型训练进展汇报纪要',
    summary: 'AI智能客服系统模型训练进展汇报，当前准确率85%',
    content: `# AI模型训练进展汇报纪要

## 会议基本信息
- **会议时间**: 2024年1月17日 16:00-16:30
- **参会人员**: 赵六(AI工程师)、孙八(数据科学家)、周九(产品经理)
- **会议主题**: AI智能客服系统模型训练进展汇报

## 训练进展

### 数据准备
- 收集客服对话数据 50万条
- 数据清洗和标注完成度 80%
- 构建训练/验证/测试集 (7:2:1)

### 模型架构
- 基础模型: GPT-3.5
- 微调策略: LoRA (Low-Rank Adaptation)
- 训练参数: 学习率 1e-4, batch size 16

### 训练结果
- 当前准确率: 85%
- 响应时间: 平均 1.2秒
- 用户满意度: 78%

## 存在问题
1. 专业术语理解准确率偏低
2. 多轮对话上下文保持能力不足
3. 情感识别准确率需要提升

## 优化方案
1. 增加专业领域训练数据
2. 改进对话状态跟踪算法
3. 集成情感分析模块

## 下周计划
- [ ] 完成剩余数据标注 (孙八, 1月19日)
- [ ] 模型参数调优 (赵六, 1月20日)
- [ ] 集成测试环境搭建 (周九, 1月22日)`,
    aiGeneratedContent: `# AI模型训练进展汇报纪要

## 会议基本信息
- **会议时间**: 2024年1月17日 16:00-16:30
- **参会人员**: 赵六(AI工程师)、孙八(数据科学家)、周九(产品经理)
- **会议主题**: AI智能客服系统模型训练进展汇报

## 训练进展

### 数据准备
- 收集客服对话数据 50万条
- 数据清洗和标注完成度 80%
- 构建训练/验证/测试集 (7:2:1)

### 模型架构
- 基础模型: GPT-3.5
- 微调策略: LoRA (Low-Rank Adaptation)
- 训练参数: 学习率 1e-4, batch size 16

### 训练结果
- 当前准确率: 85%
- 响应时间: 平均 1.2秒
- 用户满意度: 78%

## 存在问题
1. 专业术语理解准确率偏低
2. 多轮对话上下文保持能力不足
3. 情感识别准确率需要提升

## 优化方案
1. 增加专业领域训练数据
2. 改进对话状态跟踪算法
3. 集成情感分析模块

## 下周计划
- [ ] 完成剩余数据标注 (孙八, 1月19日)
- [ ] 模型参数调优 (赵六, 1月20日)
- [ ] 集成测试环境搭建 (周九, 1月22日)`,
    editedContent: `# AI模型训练进展汇报纪要

## 会议基本信息
- **会议时间**: 2024年1月17日 16:00-16:30
- **参会人员**: 赵六(AI工程师)、孙八(数据科学家)、周九(产品经理)
- **会议主题**: AI智能客服系统模型训练进展汇报

## 训练进展

### 数据准备
- 收集客服对话数据 50万条
- 数据清洗和标注完成度 80%
- 构建训练/验证/测试集 (7:2:1)

### 模型架构
- 基础模型: GPT-3.5
- 微调策略: LoRA (Low-Rank Adaptation)
- 训练参数: 学习率 1e-4, batch size 16

### 训练结果
- 当前准确率: 85%
- 响应时间: 平均 1.2秒
- 用户满意度: 78%

## 存在问题
1. 专业术语理解准确率偏低
2. 多轮对话上下文保持能力不足
3. 情感识别准确率需要提升

## 优化方案
1. 增加专业领域训练数据
2. 改进对话状态跟踪算法
3. 集成情感分析模块

## 下周计划
- [ ] 完成剩余数据标注 (孙八, 1月19日)
- [ ] 模型参数调优 (赵六, 1月20日)
- [ ] 集成测试环境搭建 (周九, 1月22日)`,
    status: 'published',
    tags: ['AI模型', '训练进展', '客服系统'],
    requirements: [],
    comments: [],
    versions: [
      {
        id: 'version_004',
        content: 'AI生成的进展汇报',
        summary: 'AI生成版本',
        createdAt: new Date('2024-01-17T16:45:00'),
        createdBy: 'AI助手',
        author: 'AI助手',
        changes: [],
        comments: []
      }
    ],
    createdAt: new Date('2024-01-17T16:45:00'),
    updatedAt: new Date('2024-01-17T16:45:00')
  }
];

// 模拟需求变更数据
const mockRequirementChanges: RequirementChange[] = [
  {
    id: 'change_001',
    requirementId: 'req_002',
    type: 'modified',
    changeType: 'modified',
    description: '搜索功能需求变更',
    oldValue: '简单的商品搜索功能',
    newValue: '智能商品搜索功能，支持语义搜索和个性化推荐',
    reason: '根据市场调研，用户需要更智能的搜索体验',
    impact: 'medium',
    author: '张三',
    timestamp: new Date('2024-01-20T10:30:00'),
    createdAt: new Date('2024-01-20T10:30:00'),
    relatedMeetingId: 'minutes_001'
  },
  {
    id: 'change_002',
    requirementId: 'req_002',
    type: 'modified',
    changeType: 'modified',
    description: '搜索功能优先级调整',
    oldValue: 'medium',
    newValue: 'high',
    reason: '业务优先级调整，需要优先实现',
    impact: 'low',
    author: '张三',
    timestamp: new Date('2024-01-20T11:00:00'),
    createdAt: new Date('2024-01-20T11:00:00'),
    relatedMeetingId: 'minutes_001'
  }
];

// 模拟需求数据
export const mockRequirements: Requirement[] = [
  {
    id: 'req_001',
    projectId: 'proj_001',
    title: '用户登录注册功能',
    description: '实现用户账号注册、登录、密码重置等基础功能',
    priority: 'high',
    status: 'draft',
    assignee: '李四',
    tags: ['用户管理', '安全'],
    source: 'meeting',
    relatedMeetings: ['minutes_001'],
    changes: mockRequirementChanges,
    createdAt: new Date('2024-01-15T09:00:00'),
    updatedAt: new Date('2024-01-20T11:00:00')
  },
  {
    id: 'req_002',
    projectId: 'proj_001',
    title: '商品搜索功能',
    description: '智能商品搜索功能，支持语义搜索和个性化推荐',
    priority: 'high',
    status: 'draft',
    assignee: '王五',
    tags: ['搜索', 'AI'],
    source: 'meeting',
    relatedMeetings: ['minutes_002'],
    changes: [],
    createdAt: new Date('2024-01-16T10:00:00'),
    updatedAt: new Date('2024-01-20T10:30:00')
  },
  {
    id: 'req_003',
    projectId: 'proj_002',
    title: '智能客服对话引擎',
    description: '基于大语言模型的智能对话系统，支持多轮对话和上下文理解',
    priority: 'high',
    status: 'draft',
    assignee: '赵六',
    tags: ['AI', '对话系统'],
    source: 'meeting',
    relatedMeetings: ['minutes_003'],
    changes: [],
    createdAt: new Date('2024-01-10T14:00:00'),
    updatedAt: new Date('2024-01-17T16:00:00')
  }
];

// 模拟时间线事件数据
export const mockTimelineEvents: TimelineEvent[] = [
  {
    id: 'event_001',
    projectId: 'proj_001',
    type: 'meeting',
    title: '项目启动会议',
    description: '电商平台重构项目正式启动',
    timestamp: new Date('2024-01-15T09:00:00'),
    relatedIds: [],
    importance: 'high',
    tags: ['启动', '会议']
  },
  {
    id: 'event_002',
    projectId: 'proj_001',
    type: 'requirement_change',
    title: '需求变更：搜索功能升级',
    description: '将简单搜索升级为智能搜索',
    timestamp: new Date('2024-01-20T10:30:00'),
    relatedIds: ['rec_001'],
    importance: 'medium',
    tags: ['需求', '变更']
  },
  {
    id: 'event_003',
    projectId: 'proj_001',
    type: 'milestone',
    title: '需求评审完成',
    description: '所有核心需求评审通过',
    timestamp: new Date('2024-01-20T11:00:00'),
    relatedIds: ['rec_001'],
    importance: 'high',
    tags: ['里程碑', '评审']
  },
  {
    id: 'event_004',
    projectId: 'proj_002',
    type: 'meeting',
    title: 'AI模型训练启动',
    description: '开始进行客服AI模型的训练工作',
    timestamp: new Date('2024-01-12T10:00:00'),
    relatedIds: [],
    importance: 'medium',
    tags: ['AI', '训练']
  },
  {
    id: 'event_005',
    projectId: 'proj_002',
    type: 'milestone',
    title: '模型训练进展汇报',
    description: 'AI模型训练达到85%准确率',
    timestamp: new Date('2024-01-17T16:00:00'),
    relatedIds: ['rec_003'],
    importance: 'high',
    tags: ['AI', '进展']
  }
];

// 模拟里程碑数据
export const mockMilestones: Milestone[] = [
  {
    id: 'milestone_001',
    projectId: 'proj_001',
    title: '需求分析完成',
    description: '所有功能需求分析和评审完成',
    date: new Date('2024-01-20'),
    targetDate: new Date('2024-01-20'),
    completedDate: new Date('2024-01-20'),
    status: 'completed',
    priority: 'high',
    progress: 100,
    relatedRequirements: ['req_001', 'req_002'],
    tags: ['需求', '分析']
  },
  {
    id: 'milestone_002',
    projectId: 'proj_001',
    title: '技术方案确定',
    description: '技术架构和实现方案确定',
    date: new Date('2024-01-25'),
    targetDate: new Date('2024-01-25'),
    status: 'pending',
    priority: 'medium',
    progress: 60,
    relatedRequirements: ['req_001', 'req_002'],
    tags: ['技术', '架构']
  },
  {
    id: 'milestone_003',
    projectId: 'proj_001',
    title: '开发环境搭建',
    description: '完成开发、测试环境的搭建',
    date: new Date('2024-01-30'),
    targetDate: new Date('2024-01-30'),
    status: 'pending',
    priority: 'medium',
    progress: 0,
    relatedRequirements: [],
    tags: ['环境', '搭建']
  },
  {
    id: 'milestone_004',
    projectId: 'proj_002',
    title: 'AI模型训练完成',
    description: 'AI客服模型训练达到预期指标',
    date: new Date('2024-01-25'),
    targetDate: new Date('2024-01-25'),
    status: 'pending',
    priority: 'high',
    progress: 85,
    relatedRequirements: ['req_003'],
    tags: ['AI', '模型']
  }
];

// 初始化所有模拟数据的函数
export const initializeMockData = () => {
  // 检查是否已经初始化过数据
  const hasInitialized = localStorage.getItem('mockDataInitialized');
  
  if (!hasInitialized) {
    // 清空现有数据
    localStorage.removeItem('ProjectStore');
    localStorage.removeItem('RecordingStore');
    localStorage.removeItem('MeetingMinutesStore');
    localStorage.removeItem('RequirementStore');
    localStorage.removeItem('TimelineStore');
    
    // 设置模拟数据
    localStorage.setItem('ProjectStore', JSON.stringify({
      state: { projects: mockProjects },
      version: 0
    }));
    
    localStorage.setItem('RecordingStore', JSON.stringify({
      state: { recordings: mockRecordings },
      version: 0
    }));
    
    localStorage.setItem('MeetingMinutesStore', JSON.stringify({
      state: { meetingMinutes: mockMeetingMinutes },
      version: 0
    }));
    
    localStorage.setItem('RequirementStore', JSON.stringify({
      state: { requirements: mockRequirements },
      version: 0
    }));
    
    localStorage.setItem('TimelineStore', JSON.stringify({
      state: { 
        timelineEvents: mockTimelineEvents,
        milestones: mockMilestones 
      },
      version: 0
    }));
    
    // 标记已初始化
    localStorage.setItem('mockDataInitialized', 'true');
    
    console.log('模拟数据初始化完成');
  }
};

// 重置数据的函数
export const resetMockData = () => {
  localStorage.removeItem('mockDataInitialized');
  initializeMockData();
};