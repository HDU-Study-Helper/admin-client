import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  CheckCircle2,
  Copy,
  Database,
  Link2,
  Plug,
  QrCode,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import { formatTime, shortId } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'

type PlatformConn = {
  id: string
  source: string
  state: string
  enabled: boolean
  auth_expires_at?: string
  error_code?: string
  updated_at?: string
}

type DWSConn = {
  id: string
  profile?: string
  state: string
  enabled: boolean
  updated_at?: string
}

type PreviewConn = {
  source: string
  connection_id: string
  state: string
  enabled: boolean
  error_code?: string
  updated_at?: string
  resources?: Array<{
    kind: string
    record_count?: number
    last_success_at?: string
    last_attempt_at?: string
    last_error_code?: string
    last_page_count?: number
    last_duration_ms?: number
    in_progress?: boolean
  }>
}

type PreviewRecord = {
  id?: string
  kind?: string
  observed_at?: string
  external_id?: string
  parent_id?: string
  content?: Record<string, unknown>
}

const SOURCE_LABELS: Record<string, string> = {
  chaoxing: '超星学习通',
  mooc: '中国大学 MOOC',
  jwxt: '杭电教务',
  ucampus: 'U校园',
  dws: '钉钉 DWS',
}

function stateBadge(state: string, enabled?: boolean) {
  if (enabled === false || state === 'disabled') return <Badge variant="secondary">已停用</Badge>
  if (state === 'active' || state === 'authorized' || state === 'succeeded')
    return <Badge variant="success">已连接</Badge>
  if (state === 'pending' || state === 'scanned') return <Badge variant="warning">待授权</Badge>
  if (state === 'expired' || state === 'error' || state === 'failed')
    return <Badge variant="destructive">{state === 'expired' ? '授权过期' : '异常'}</Badge>
  return <Badge variant="outline">{state || '未知'}</Badge>
}

export function ConnectionsPage() {
  const toast = useToast()
  const [subTab, setSubTab] = useState('platforms')
  const [loading, setLoading] = useState(false)
  const [connections, setConnections] = useState<PlatformConn[]>([])
  const [dwsConns, setDwsConns] = useState<DWSConn[]>([])
  const [previewOverview, setPreviewOverview] = useState<PreviewConn[]>([])

  // JWXT login dialog
  const [jwxtOpen, setJwxtOpen] = useState(false)
  const [jwxtUser, setJwxtUser] = useState('')
  const [jwxtPass, setJwxtPass] = useState('')

  // QR platform login dialog
  const [qrOpen, setQrOpen] = useState(false)
  const [qrSource, setQrSource] = useState('chaoxing')
  const [qrConnId, setQrConnId] = useState('')
  const [qrImg, setQrImg] = useState('')
  const [qrStatus, setQrStatus] = useState('')
  const [qrBusy, setQrBusy] = useState(false)

  // DWS groups dialog
  const [dwsModalConn, setDwsModalConn] = useState<string | null>(null)
  const [dwsAvailable, setDwsAvailable] = useState<Array<{ id: string; name: string }>>([])
  const [dwsSelected, setDwsSelected] = useState<Set<string>>(new Set())
  const [dwsLoading, setDwsLoading] = useState(false)
  const [dwsSaving, setDwsSaving] = useState(false)

  // Archive preview state
  const [pvSource, setPvSource] = useState('')
  const [pvConnId, setPvConnId] = useState('')
  const [pvResource, setPvResource] = useState('')
  const [pvRecords, setPvRecords] = useState<PreviewRecord[]>([])
  const [pvAfter, setPvAfter] = useState(0)
  const [pvNext, setPvNext] = useState(0)
  const [selectedRecord, setSelectedRecord] = useState<PreviewRecord | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [pRes, dRes, ovRes] = await Promise.all([
        api<{ items?: PlatformConn[] }>('/platforms/connections').catch(() => ({ items: [] })),
        api<{ items?: DWSConn[] }>('/dws/connections').catch(() => ({ items: [] })),
        api<{ items?: PreviewConn[] }>('/preview/overview').catch(() => ({ items: [] })),
      ])
      setConnections(pRes.items || [])
      setDwsConns(dRes.items || [])
      const ov = (ovRes.items || []).filter((x) => x.connection_id)
      setPreviewOverview(ov)
      if (!pvSource && ov.length > 0) {
        const first = ov.find((x) => x.enabled && x.state === 'active') || ov[0]
        setPvSource(first.source)
        setPvConnId(first.connection_id)
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [pvSource, toast])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const loadPreviewRecords = useCallback(
    async (after = 0) => {
      if (!pvSource || !pvConnId) return
      try {
        const q = new URLSearchParams({
          source: pvSource,
          connection_id: pvConnId,
          resource: pvResource,
          after: String(after),
          limit: '20',
        })
        const res = await api<{ items?: PreviewRecord[]; next_after?: number }>(`/preview/records?${q}`)
        setPvRecords(res.items || [])
        setPvAfter(after)
        setPvNext(res.next_after && res.next_after > after ? res.next_after : 0)
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    },
    [pvSource, pvConnId, pvResource, toast],
  )

  useEffect(() => {
    if (subTab === 'preview' && pvSource && pvConnId) {
      void loadPreviewRecords(0)
    }
  }, [subTab, pvSource, pvConnId, pvResource, loadPreviewRecords])

  const handleJwxtLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api('/platforms/jwxt/login', {
        method: 'POST',
        body: { username: jwxtUser.trim(), password: jwxtPass },
      })
      toast('教务连接登录成功', 'success')
      setJwxtPass('')
      setJwxtOpen(false)
      void loadAll()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const triggerSync = async (id: string) => {
    try {
      await api(`/platforms/connections/${encodeURIComponent(id)}/sync`, { method: 'POST', body: {} })
      toast('已触发连接同步', 'success')
      void loadAll()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const removeConnection = async (id: string) => {
    if (!confirm('确认断开并删除该连接凭据？（已归档数据将保留）')) return
    try {
      await api(`/platforms/connections/${encodeURIComponent(id)}`, { method: 'DELETE' })
      toast('已移除连接', 'success')
      void loadAll()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const startQrLogin = async (source: string) => {
    setQrSource(source)
    setQrBusy(true)
    setQrImg('')
    setQrStatus('正在生成二维码...')
    setQrConnId('')
    try {
      const res = await api<{
        connection?: { id?: string }
        auth?: { status?: string; qr_image?: string; qr_url?: string }
      }>(`/platforms/${encodeURIComponent(source)}/auth`, { method: 'POST', body: {} })
      const cid = res.connection?.id || ''
      setQrConnId(cid)
      setQrStatus(res.auth?.status || 'pending')
      if (res.auth?.qr_image) {
        setQrImg(res.auth.qr_image)
      } else if (res.auth?.qr_url) {
        const dataUrl = await QRCode.toDataURL(res.auth.qr_url, { width: 220, margin: 1 })
        setQrImg(dataUrl)
      } else if (cid) {
        setQrImg(`/api/v1/platforms/connections/${encodeURIComponent(cid)}/qr?t=${Date.now()}`)
      }
    } catch (err) {
      setQrStatus('')
      toast((err as Error).message, 'error')
    } finally {
      setQrBusy(false)
    }
  }

  useEffect(() => {
    if (!qrOpen || !qrConnId || qrStatus === 'authorized' || qrStatus === 'expired') return
    const timer = window.setInterval(async () => {
      try {
        const a = await api<{ status?: string }>(`/platforms/connections/${encodeURIComponent(qrConnId)}/auth`)
        if (a.status) setQrStatus(a.status)
        if (a.status === 'authorized') {
          toast('扫码授权成功', 'success')
          setQrOpen(false)
          void loadAll()
        }
      } catch {
        // ignore transient poll errors
      }
    }, 2500)
    return () => window.clearInterval(timer)
  }, [qrOpen, qrConnId, qrStatus, loadAll, toast])

  const openDwsGroups = async (connId: string) => {
    setDwsModalConn(connId)
    setDwsLoading(true)
    try {
      const [avail, saved] = await Promise.all([
        api<{ items?: Array<{ id: string; name: string }> }>(
          `/dws/connections/${encodeURIComponent(connId)}/available-groups`,
        ).catch(() => ({ items: [] })),
        api<{ items?: Array<{ id: string; name: string }> }>(
          `/dws/connections/${encodeURIComponent(connId)}/groups`,
        ).catch(() => ({ items: [] })),
      ])
      const mergedMap = new Map<string, { id: string; name: string }>()
      for (const g of [...(saved.items || []), ...(avail.items || [])]) {
        mergedMap.set(g.id, g)
      }
      setDwsAvailable(Array.from(mergedMap.values()))
      setDwsSelected(new Set((saved.items || []).map((g) => g.id)))
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setDwsLoading(false)
    }
  }

  const saveDwsGroups = async () => {
    if (!dwsModalConn) return
    setDwsSaving(true)
    try {
      const groups = dwsAvailable.filter((g) => dwsSelected.has(g.id))
      await api(`/dws/connections/${encodeURIComponent(dwsModalConn)}/groups`, {
        method: 'PUT',
        body: { groups },
      })
      toast(`已保存 ${groups.length} 个采集群`, 'success')
      setDwsModalConn(null)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setDwsSaving(false)
    }
  }

  const currentOv = previewOverview.find((x) => x.source === pvSource && x.connection_id === pvConnId)
  const sourcesInOv = Array.from(new Set(previewOverview.map((x) => x.source)))
  const connsForSource = previewOverview.filter((x) => x.source === pvSource)

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">连接与归档数据</h1>
          <p className="text-sm text-muted-foreground">管理多平台学业账号连接、钉钉 DWS 通道与数据库原始归档预览。</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setJwxtOpen(true)}>
            <Plug className="size-4" />
            教务登录
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setQrOpen(true)
              setQrImg('')
              setQrConnId('')
              setQrStatus('')
            }}
          >
            <QrCode className="size-4" />
            扫码连接平台
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
            刷新
          </Button>
        </div>
      </div>

      <Tabs value={subTab} onValueChange={setSubTab}>
        <TabsList>
          <TabsTrigger value="platforms">平台与钉钉连接 ({connections.length + dwsConns.length})</TabsTrigger>
          <TabsTrigger value="preview">归档数据浏览</TabsTrigger>
        </TabsList>

        <TabsContent value="platforms" className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {connections.map((c) => (
              <Card key={c.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{SOURCE_LABELS[c.source] || c.source}</CardTitle>
                      <CardDescription className="font-mono text-xs mt-1">{shortId(c.id, 16)}</CardDescription>
                    </div>
                    {stateBadge(c.state, c.enabled)}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-muted-foreground">
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-2.5">
                    <div>
                      <div className="text-[11px]">最近更新</div>
                      <div className="font-medium text-foreground mt-0.5 tabular-nums">{formatTime(c.updated_at)}</div>
                    </div>
                    <div>
                      <div className="text-[11px]">会话过期</div>
                      <div className="font-medium text-foreground mt-0.5 tabular-nums">{formatTime(c.auth_expires_at)}</div>
                    </div>
                  </div>
                  {c.error_code && (
                    <div className="flex items-center gap-1.5 rounded-md bg-red-50 px-2.5 py-1.5 text-red-700 border border-red-200">
                      <ShieldAlert className="size-3.5 shrink-0" />
                      <span className="truncate">{c.error_code}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button variant="outline" size="sm" onClick={() => void triggerSync(c.id)} disabled={!c.enabled}>
                      <RefreshCw className="size-3.5" />
                      同步
                    </Button>
                    <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => void removeConnection(c.id)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Link2 className="size-4 text-muted-foreground" />
                    钉钉 DWS 连接
                  </CardTitle>
                  <CardDescription>用于同步授权钉钉群通知与附件元数据。</CardDescription>
                </div>
                {dwsConns.length > 0 && (
                  <Button variant="outline" size="sm" onClick={() => void openDwsGroups(dwsConns[0].id)}>
                    <SlidersHorizontal className="size-3.5" />
                    配置采集群
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>连接 ID</TableHead>
                    <TableHead>Profile</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>更新时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dwsConns.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-mono text-xs">{shortId(d.id, 14)}</TableCell>
                      <TableCell className="max-w-[260px] truncate">{d.profile || '—'}</TableCell>
                      <TableCell>{stateBadge(d.state, d.enabled)}</TableCell>
                      <TableCell className="text-muted-foreground">{formatTime(d.updated_at)}</TableCell>
                    </TableRow>
                  ))}
                  {dwsConns.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                        暂无 DWS 连接
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="preview" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Database className="size-4 text-muted-foreground" />
                数据库归档快照
              </CardTitle>
              <CardDescription>直接读取当前账号本地 PostgreSQL 归档，不触发外部平台抓取。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>来源</Label>
                  <Select
                    value={pvSource}
                    onValueChange={(src) => {
                      setPvSource(src)
                      const next = previewOverview.find((x) => x.source === src)
                      setPvConnId(next?.connection_id || '')
                      setPvResource('')
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择来源" />
                    </SelectTrigger>
                    <SelectContent>
                      {sourcesInOv.map((s) => (
                        <SelectItem key={s} value={s}>
                          {SOURCE_LABELS[s] || s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>连接</Label>
                  <Select
                    value={pvConnId}
                    onValueChange={(v) => {
                      setPvConnId(v)
                      setPvResource('')
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择连接" />
                    </SelectTrigger>
                    <SelectContent>
                      {connsForSource.map((c) => (
                        <SelectItem key={c.connection_id} value={c.connection_id}>
                          {shortId(c.connection_id, 14)} · {c.state}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>资源类型</Label>
                  <Select value={pvResource} onValueChange={setPvResource}>
                    <SelectTrigger>
                      <SelectValue placeholder="全部资源" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">全部资源</SelectItem>
                      {(currentOv?.resources || []).map((r) => (
                        <SelectItem key={r.kind} value={r.kind}>
                          {r.kind} ({r.record_count ?? 0})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {currentOv?.resources && currentOv.resources.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {currentOv.resources.map((r) => (
                    <button
                      key={r.kind}
                      type="button"
                      onClick={() => setPvResource(pvResource === r.kind ? '' : r.kind)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        pvResource === r.kind
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-muted/40 hover:bg-muted text-foreground'
                      }`}
                    >
                      <span>{r.kind}</span>
                      <span className="opacity-75 tabular-nums">{r.record_count ?? 0}</span>
                      {r.last_error_code ? (
                        <ShieldAlert className="size-3 text-red-500" />
                      ) : r.last_success_at ? (
                        <CheckCircle2 className="size-3 text-emerald-500" />
                      ) : null}
                    </button>
                  ))}
                </div>
              )}

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>标题 / 摘要</TableHead>
                    <TableHead>资源</TableHead>
                    <TableHead>观察时间</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pvRecords.map((rec, idx) => {
                    const c = rec.content || {}
                    const title =
                      (typeof c.title === 'string' && c.title) ||
                      (typeof c.name === 'string' && c.name) ||
                      (typeof c.text === 'string' && c.text.slice(0, 80)) ||
                      '（无文本摘要）'
                    return (
                      <TableRow key={rec.id || idx} className="cursor-pointer" onClick={() => setSelectedRecord(rec)}>
                        <TableCell className="max-w-[420px] truncate font-medium">{title}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{rec.kind || '—'}</Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{formatTime(rec.observed_at)}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => setSelectedRecord(rec)}>
                            详情
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  {pvRecords.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                        当前筛选条件下无归档记录
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>

              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">当前偏移：{pvAfter} · 本页 {pvRecords.length} 条</span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={pvAfter === 0} onClick={() => void loadPreviewRecords(0)}>
                    回到首批
                  </Button>
                  <Button variant="outline" size="sm" disabled={!pvNext} onClick={() => void loadPreviewRecords(pvNext)}>
                    下一页
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* JWXT Login Dialog */}
      <Dialog open={jwxtOpen} onOpenChange={setJwxtOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>杭电教务登录</DialogTitle>
            <DialogDescription>会话经服务端 AES-256-GCM 加密保存，不落盘原始密码。</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleJwxtLogin} className="space-y-4">
            <div className="space-y-1.5">
              <Label>学号 / 统一认证账号</Label>
              <Input value={jwxtUser} onChange={(e) => setJwxtUser(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>统一认证密码</Label>
              <Input type="password" value={jwxtPass} onChange={(e) => setJwxtPass(e.target.value)} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setJwxtOpen(false)}>
                取消
              </Button>
              <Button type="submit">登录并保存</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* QR Platform Login Dialog */}
      <Dialog open={qrOpen} onOpenChange={setQrOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>扫码连接学习平台</DialogTitle>
            <DialogDescription>选择平台生成官方二维码，使用对应 App 扫码确认即可完成授权。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(['chaoxing', 'mooc', 'ucampus'] as const).map((src) => (
                <Button
                  key={src}
                  type="button"
                  size="sm"
                  variant={qrSource === src && qrImg ? 'default' : 'outline'}
                  disabled={qrBusy}
                  onClick={() => void startQrLogin(src)}
                >
                  {SOURCE_LABELS[src]}
                </Button>
              ))}
            </div>
            <div className="flex flex-col items-center justify-center rounded-lg border bg-muted/30 p-6 min-h-[240px]">
              {qrImg ? (
                <img src={qrImg} alt="平台登录二维码" className="h-48 w-48 rounded-md bg-white p-2 shadow-xs" />
              ) : (
                <QrCode className="size-12 text-muted-foreground/40" />
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                {qrStatus === 'pending'
                  ? '等待扫码中（每 2.5 秒自动检查）...'
                  : qrStatus === 'scanned'
                    ? '已扫码，请在手机端确认登录...'
                    : qrStatus === 'expired'
                      ? '二维码已过期，请重新点击平台按钮生成'
                      : qrStatus || '请选择上方平台生成二维码'}
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* DWS Groups Config Dialog */}
      <Dialog open={!!dwsModalConn} onOpenChange={(o) => !o && setDwsModalConn(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>配置钉钉采集群</DialogTitle>
            <DialogDescription>勾选需要纳入增量同步的授权钉钉群。</DialogDescription>
          </DialogHeader>
          {dwsLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">正在加载可用群列表...</div>
          ) : dwsAvailable.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">暂无可用群，请先确认钉钉连接会话有效。</div>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {dwsAvailable.map((g) => {
                const checked = dwsSelected.has(g.id)
                return (
                  <div key={g.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                    <div className="min-w-0 pr-3">
                      <div className="truncate font-medium">{g.name || g.id}</div>
                      <div className="truncate font-mono text-[11px] text-muted-foreground">{g.id}</div>
                    </div>
                    <Switch
                      checked={checked}
                      onCheckedChange={(v) => {
                        setDwsSelected((prev) => {
                          const next = new Set(prev)
                          if (v) next.add(g.id)
                          else next.delete(g.id)
                          return next
                        })
                      }}
                    />
                  </div>
                )
              })}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDwsModalConn(null)}>
              取消
            </Button>
            <Button type="button" onClick={() => void saveDwsGroups()} disabled={dwsSaving || dwsLoading}>
              {dwsSaving ? '保存中...' : '保存配置'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Record Detail Sheet */}
      <Dialog open={!!selectedRecord} onOpenChange={(o) => !o && setSelectedRecord(null)}>
        <SheetContent>
          <DialogHeader>
            <DialogTitle>归档记录详情</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {selectedRecord?.kind} · {selectedRecord?.external_id || selectedRecord?.id}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(JSON.stringify(selectedRecord, null, 2))
                toast('已复制 JSON', 'success')
              }}
            >
              <Copy className="size-3.5" />
              复制 JSON
            </Button>
          </div>
          <pre className="rounded-lg border bg-muted/50 p-4 text-xs font-mono whitespace-pre-wrap break-all overflow-auto flex-1">
            {selectedRecord ? JSON.stringify(selectedRecord, null, 2) : ''}
          </pre>
        </SheetContent>
      </Dialog>
    </div>
  )
}
