import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Plus, RefreshCw, Shield, Trash2, UserCog } from 'lucide-react'
import { api } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useToast } from '@/components/ui/toast'

type UserRow = {
  id: string
  username: string
  display_name: string
  role: 'admin' | 'user'
  disabled: boolean
}

export function UsersPage({ currentUserId }: { currentUserId: string }) {
  const toast = useToast()
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ username: '', display_name: '', password: '', role: 'user' as 'user' | 'admin' })
  const [pwdForm, setPwdForm] = useState({ current_password: '', password: '' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api<{ items?: UserRow[] }>('/users')
      setUsers(res.items || [])
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void load()
  }, [load])

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api('/users', { method: 'POST', body: form })
      toast(`已创建用户 ${form.username}`, 'success')
      setForm({ username: '', display_name: '', password: '', role: 'user' })
      setCreateOpen(false)
      void load()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const toggleDisabled = async (u: UserRow, disabled: boolean) => {
    try {
      await api(`/users/${encodeURIComponent(u.id)}`, {
        method: 'PUT',
        body: { display_name: u.display_name, role: u.role, disabled },
      })
      toast(`${u.username} 已${disabled ? '禁用' : '启用'}`, 'success')
      void load()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const deleteUser = async (u: UserRow) => {
    if (!confirm(`确定永久删除账号 ${u.username}？`)) return
    try {
      await api(`/users/${encodeURIComponent(u.id)}`, { method: 'DELETE' })
      toast(`已删除 ${u.username}`, 'success')
      void load()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const changeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api('/auth/password', { method: 'POST', body: pwdForm })
      toast('密码已修改，请重新登录', 'success')
      setPwdForm({ current_password: '', password: '' })
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">用户与安全</h1>
          <p className="text-sm text-muted-foreground">管理多用户账号角色、启停状态及当前登录密码。</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
            刷新
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            新建用户
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <UserCog className="size-4 text-muted-foreground" />
            用户列表 ({users.length})
          </CardTitle>
          <CardDescription>修改角色或禁用账号会使目标用户所有活跃会话立即失效。</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>用户名</TableHead>
                <TableHead>显示名</TableHead>
                <TableHead>角色</TableHead>
                <TableHead>启用状态</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-mono text-xs font-medium">
                    {u.username}
                    {u.id === currentUserId && (
                      <Badge variant="info" className="ml-2">
                        当前账号
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{u.display_name}</TableCell>
                  <TableCell>
                    <Badge variant={u.role === 'admin' ? 'default' : 'secondary'}>
                      {u.role === 'admin' && <Shield className="size-3" />}
                      {u.role}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={!u.disabled}
                      disabled={u.id === currentUserId}
                      onCheckedChange={(checked) => void toggleDisabled(u, !checked)}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={u.id === currentUserId}
                      className="text-destructive hover:text-destructive"
                      onClick={() => void deleteUser(u)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="max-w-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-muted-foreground" />
            修改当前账号密码
          </CardTitle>
          <CardDescription>新密码须为 12–72 字节；修改后将自动注销所有设备会话。</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={changeOwnPassword} className="grid gap-3 sm:grid-cols-3 items-end">
            <div className="space-y-1.5">
              <Label>当前密码</Label>
              <Input
                type="password"
                value={pwdForm.current_password}
                onChange={(e) => setPwdForm((p) => ({ ...p, current_password: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>新密码</Label>
              <Input
                type="password"
                minLength={12}
                maxLength={72}
                value={pwdForm.password}
                onChange={(e) => setPwdForm((p) => ({ ...p, password: e.target.value }))}
                required
              />
            </div>
            <Button type="submit" variant="outline">
              更新密码
            </Button>
          </form>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>新建用户</DialogTitle>
            <DialogDescription>用户名 3–32 位（字母/数字/下划线），密码 12–72 字节。</DialogDescription>
          </DialogHeader>
          <form onSubmit={createUser} className="space-y-4">
            <div className="space-y-1.5">
              <Label>用户名</Label>
              <Input value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} required />
            </div>
            <div className="space-y-1.5">
              <Label>显示名</Label>
              <Input
                value={form.display_name}
                onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>初始密码</Label>
              <Input
                type="password"
                minLength={12}
                maxLength={72}
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>角色</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm((f) => ({ ...f, role: v as 'user' | 'admin' }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">普通用户</SelectItem>
                  <SelectItem value="admin">管理员</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                取消
              </Button>
              <Button type="submit">创建用户</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
