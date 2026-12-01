import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Bot,
  LogOut,
  Menu,
  MessageSquare,
  Plug,
  Shield,
  Users,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input, Label } from '@/components/ui/input'
import { ToastProvider, useToast } from '@/components/ui/toast'
import { ConnectionsPage } from '@/pages/ConnectionsPage'
import { AcademicPage } from '@/pages/AcademicPage'
import { AgentsPage } from '@/pages/AgentsPage'
import { TasksPage } from '@/pages/TasksPage'
import { ChatDebugPage } from '@/pages/ChatDebugPage'
import { UsersPage } from '@/pages/UsersPage'

type SessionUser = {
  id: string
  username: string
  display_name: string
  role: 'admin' | 'user'
}

type NavKey = 'connections' | 'academic' | 'agents' | 'tasks' | 'chat' | 'users'

const NAV_ITEMS: Array<{ key: NavKey; path: string; label: string; group: string; icon: typeof Plug }> = [
  { key: 'connections', path: '/admin', label: '连接与数据', group: '数据源', icon: Plug },
  { key: 'academic', path: '/admin/academic', label: '学业归档', group: '数据源', icon: BookOpen },
  { key: 'agents', path: '/admin/agents', label: '智能体与模型', group: '多智能体', icon: Bot },
  { key: 'tasks', path: '/admin/tasks', label: '运行与结果', group: '多智能体', icon: Activity },
  { key: 'chat', path: '/admin/chat', label: 'Chat 调试', group: '多智能体', icon: MessageSquare },
  { key: 'users', path: '/admin/users', label: '用户与安全', group: '系统', icon: Users },
]

function resolveKey(pathname: string): NavKey {
  if (pathname.startsWith('/admin/academic')) return 'academic'
  if (pathname.startsWith('/admin/agents')) return 'agents'
  if (pathname.startsWith('/admin/tasks')) return 'tasks'
  if (pathname.startsWith('/admin/chat')) return 'chat'
  if (pathname.startsWith('/admin/users')) return 'users'
  return 'connections'
}

function AcademicMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M7 19.2C14.8 16.5 23.2 18.2 30 23.2V50.2C23.2 45.2 14.8 43.5 7 44.6V19.2ZM13 24.4V28.6C17.4 29 21.5 30.1 25 32V27.8C21.5 25.9 17.4 24.8 13 24.4Z"
      />
      <path d="M7 48.6C15 48.3 23.2 50.6 30 55.4V58.4C23.2 53.6 15 51.3 7 51.6V48.6Z" />
      <path
        fillRule="evenodd"
        d="M34 23.2C40.4 13.6 48.6 9 57 8.4C58.1 8.3 58.6 9 58.6 10.2V36.4C58.6 37.4 58 38 56.9 38.2C48.8 39.4 40.6 43.4 34 50.4V23.2ZM40.2 26.2V30.4C44.1 26.2 48.4 23.2 53.2 21.1V16.8C48.4 18.9 44.1 21.9 40.2 26.2Z"
      />
    </svg>
  )
}

function AdminAppInner() {
  const toast = useToast()
  const [user, setUser] = useState<SessionUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [active, setActive] = useState<NavKey>(() => resolveKey(window.location.pathname))
  const [mobileMenu, setMobileMenu] = useState(false)
  const [loginUser, setLoginUser] = useState('')
  const [loginPass, setLoginPass] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)

  const checkSession = useCallback(async () => {
    setChecking(true)
    try {
      const me = await api<SessionUser>('/auth/me')
      setUser(me)
    } catch {
      setUser(null)
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void checkSession()
  }, [checkSession])

  useEffect(() => {
    const onPop = () => setActive(resolveKey(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = (item: (typeof NAV_ITEMS)[number]) => {
    setActive(item.key)
    setMobileMenu(false)
    if (window.location.pathname !== item.path) {
      window.history.pushState({}, '', item.path)
    }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoggingIn(true)
    try {
      await api('/auth/login', { method: 'POST', body: { username: loginUser.trim(), password: loginPass } })
      setLoginPass('')
      await checkSession()
      toast('登录成功', 'success')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setLoggingIn(false)
    }
  }

  const handleLogout = async () => {
    try {
      await api('/auth/logout', { method: 'POST', body: {} })
      setUser(null)
      toast('已退出登录')
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">
        正在校验登录状态...
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="w-full max-w-sm animate-fade-up">
          <CardHeader className="space-y-1">
            <div className="flex items-center gap-3 mb-2">
              <AcademicMark className="size-8 shrink-0 text-[#2f2f2b]" />
              <div className="min-w-0 text-left">
                <div className="font-misans-regular text-[20px] font-normal leading-none tracking-normal text-[#2f2f2b]">
                  控制台。
                </div>
                <div className="font-misans text-[11px] font-normal leading-tight tracking-normal text-[#827c71] mt-1">
                  Admin Console
                </div>
              </div>
            </div>
            <CardTitle className="text-xl">登录管理后台</CardTitle>
            <CardDescription>使用管理员账号登录，与 Study OS 共享同源会话。</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label>用户名</Label>
                <Input
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>密码</Label>
                <Input
                  type="password"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={loggingIn}>
                {loggingIn ? '登录中...' : '登录'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    )
  }

  const activeItem = NAV_ITEMS.find((x) => x.key === active) || NAV_ITEMS[0]
  const groups = ['数据源', '多智能体', '系统']

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 border-b px-4">
        <AcademicMark className="size-8 shrink-0 text-[#2f2f2b]" />
        <div className="min-w-0 text-left">
          <div className="font-misans-regular text-[15px] font-normal leading-none tracking-normal text-[#2f2f2b]">
            控制台。
          </div>
          <div className="font-misans text-[10px] font-normal leading-tight tracking-normal text-[#827c71] mt-1">
            Admin Console
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="后台导航">
        {groups.map((g) => (
          <div key={g} className="space-y-1">
            <div className="px-2.5 text-[11px] font-medium text-muted-foreground">{g}</div>
            {NAV_ITEMS.filter((x) => x.group === g).map((item) => {
              const Icon = item.icon
              const isCurrent = active === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(item)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                  }`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="border-t p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-2.5 py-2">
          <div className="min-w-0">
            <div className="text-xs font-medium truncate flex items-center gap-1.5">
              <Shield className="size-3 text-emerald-600 shrink-0" />
              {user.display_name || user.username}
            </div>
            <div className="text-[11px] text-muted-foreground font-mono truncate">@{user.username}</div>
          </div>
          <Button variant="ghost" size="icon" className="size-7 shrink-0" onClick={() => void handleLogout()} title="退出登录">
            <LogOut className="size-3.5" />
          </Button>
        </div>
        <Button variant="outline" size="sm" className="w-full justify-start" asChild>
          <a href="/">
            <ArrowLeft className="size-3.5" />
            返回学生端 Study OS
          </a>
        </Button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r bg-sidebar sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" onClick={() => setMobileMenu(false)} />
          <aside className="relative z-10 w-64 bg-sidebar border-r h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenu(false)}
              className="absolute right-3 top-3.5 p-1.5 rounded-md text-muted-foreground hover:bg-muted"
            >
              <X className="size-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b bg-background/85 backdrop-blur-md px-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden size-8"
              onClick={() => setMobileMenu(true)}
              aria-label="打开导航"
            >
              <Menu className="size-4" />
            </Button>
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground truncate">
              <span>Admin</span>
              <span>/</span>
              <span className="font-medium text-foreground">{activeItem.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-block size-2 rounded-full bg-emerald-500" />
            <span className="hidden sm:inline">已连接本地服务</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {active === 'connections' && <ConnectionsPage />}
          {active === 'academic' && <AcademicPage />}
          {active === 'agents' && <AgentsPage />}
          {active === 'tasks' && <TasksPage />}
          {active === 'chat' && <ChatDebugPage />}
          {active === 'users' && <UsersPage currentUserId={user.id} />}
        </main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <AdminAppInner />
    </ToastProvider>
  )
}
