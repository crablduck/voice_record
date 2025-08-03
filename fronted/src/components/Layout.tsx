import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Home,
  FolderOpen,
  Mic,
  FileText,
  GitBranch,
  Clock,
  History,
  Menu,
  X,
  Bell,
  ChevronDown
} from 'lucide-react';
import { useNotificationStore, useProjectStore } from '../store';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { getUnreadCount } = useNotificationStore();
  const { projects, currentProject, setCurrentProject } = useProjectStore();
  const unreadCount = getUnreadCount();

  // 点击外部关闭下拉菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProjectDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const navigation = [
    { name: '首页', href: '/', icon: Home },
    { name: '项目管理', href: '/projects', icon: FolderOpen },
    { name: '录音', href: '/recording', icon: Mic },
    { name: '需求追踪', href: '/requirements', icon: GitBranch },
    { name: '时间线', href: '/timeline', icon: Clock },
    { name: '历史记录', href: '/history', icon: History },
  ];

  const isActive = (href: string) => {
    if (href === '/') {
      return location.pathname === '/';
    }
    return location.pathname.startsWith(href);
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* 移动端侧边栏遮罩 */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-gray-600 bg-opacity-75 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 侧边栏 */}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-lg transform transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-full flex-col">
          {/* 项目切换器 */}
          <div className="flex h-16 items-center justify-between px-6 border-b border-gray-200">
            <div className="relative flex-1" ref={dropdownRef}>
              <button
                onClick={() => setProjectDropdownOpen(!projectDropdownOpen)}
                className="flex items-center w-full px-3 py-2 text-left bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <FolderOpen className="h-5 w-5 text-blue-600 mr-2" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900 truncate">
                    {currentProject?.name || '选择项目'}
                  </div>
                  <div className="text-xs text-gray-500 truncate">
                    {currentProject?.description || '未选择项目'}
                  </div>
                </div>
                <ChevronDown className="h-4 w-4 text-gray-400 ml-2" />
              </button>
              
              {/* 项目下拉菜单 */}
              {projectDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-64 overflow-y-auto">
                  {projects.length === 0 ? (
                    <div className="px-3 py-2 text-sm text-gray-500">
                      暂无项目
                    </div>
                  ) : (
                    projects.map((project) => (
                      <button
                        key={project.id}
                        onClick={() => {
                          setCurrentProject(project);
                          setProjectDropdownOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left hover:bg-gray-50 transition-colors ${
                          currentProject?.id === project.id ? 'bg-blue-50 text-blue-700' : 'text-gray-900'
                        }`}
                      >
                        <div className="text-sm font-medium truncate">{project.name}</div>
                        <div className="text-xs text-gray-500 truncate">{project.description}</div>
                      </button>
                    ))
                  )}
                  <div className="border-t border-gray-200">
                    <Link
                      to="/projects"
                      onClick={() => setProjectDropdownOpen(false)}
                      className="block w-full px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 transition-colors"
                    >
                      + 创建新项目
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <button
              className="lg:hidden ml-2"
              onClick={() => setSidebarOpen(false)}
            >
              <X className="h-6 w-6 text-gray-400" />
            </button>
          </div>

          {/* 导航菜单 */}
          <nav className="flex-1 px-4 py-6 space-y-2">
            {navigation.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                    isActive(item.href)
                      ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-700'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                  onClick={() => setSidebarOpen(false)}
                >
                  <Icon className="mr-3 h-5 w-5" />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          {/* 底部信息 */}
          <div className="border-t border-gray-200 p-4">
            <div className="text-xs text-gray-500">
              录音会议纪要工具 v1.0
            </div>
          </div>
        </div>
      </div>

      {/* 主内容区域 */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* 顶部导航栏 */}
        <header className="bg-white shadow-sm border-b border-gray-200">
          <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
            <div className="flex items-center">
              <button
                className="lg:hidden"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu className="h-6 w-6 text-gray-400" />
              </button>
              <h1 className="ml-4 text-lg font-semibold text-gray-900 lg:ml-0">
                {navigation.find(item => isActive(item.href))?.name || '首页'}
              </h1>
            </div>

            <div className="flex items-center space-x-4">
              {/* 通知按钮 */}
              <button className="relative p-2 text-gray-400 hover:text-gray-500">
                <Bell className="h-6 w-6" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-red-500 text-xs text-white flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* 用户头像 */}
              <div className="h-8 w-8 rounded-full bg-blue-600 flex items-center justify-center">
                <span className="text-sm font-medium text-white">U</span>
              </div>
            </div>
          </div>
        </header>

        {/* 主内容 */}
        <main className="flex-1 overflow-auto">
          <div className="h-full">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Layout;