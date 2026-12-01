import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Clock, Layers, Play, RefreshCw, Sparkles, Timer } from 'lucide-react'
import { api } from '@/lib/api'
import { formatTime, shortId } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogDescription, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'

type RoundInfo = {
  id: string
  status: string
  started_at?: string
  finished_at?: string
  results?: Array<{ source: string; status: string; created?: number; updated?: number; failed?: number }>
}

type BatchInfo = {
  id: string
  round_id?: string
  source: string
  status: string
  stage?: string
  change_count?: number
  attempts?: number
  error_code?: string
}

type ControlItem = {
  item_id: string
  round_id?: string
  title?: string
  source?: string
  status: string
  reason?: string
  updated_at?: string
}

type LiveRun = {
  run_id: string
  agent_name?: string
  workflow_name?: string
  state: string
  business_status?: string
  model_calls?: number
  tool_calls?: number
  last_tool?: string
  started_at?: string
}

type ArtifactRow = {
  artifact_id?: string
  type?: string
  kind?: string
  title?: string
  description?: string
  data?: unknown
}

type SchedulerTask = {
  id: string
  name: string
  enabled: boolean
  active?: boolean
  running: boolean
  pending: boolean
  interval_seconds: number
  next_run?: string
  last_finished?: string
}

export function TasksPage() {
  const toast = useToast()
  const [tab, setTab] = useState('items')
  const [autoPoll, setAutoPoll] = useState(true)
  const [loading, setLoading] = useState(false)
  const [rounds, setRounds] = useState<RoundInfo[]>([])
  const [selectedRound, setSelectedRound] = useState('')
  const [batches, setBatches] = useState<BatchInfo[]>([])
  const [runs, setRuns] = useState<LiveRun[]>([])
  const [items, setItems] = useState<ControlItem[]>([])
  const [artifacts, setArtifacts] = useState<ArtifactRow[]>([])
  const [tasks, setTasks] = useState<SchedulerTask[]>([])
  const [intervalDrafts, setIntervalDrafts] = useState<Record<string, number>>({})
  const [firstRunState, setFirstRunState] = useState<{ state?: string; error?: string }>({})
  const [itemSearch, setItemSearch] = useState('')
  const [itemFilter, setItemFilter] = useState('')
  const [sheetDetail, setSheetDetail] = useState<{ title: string; data: unknown } | null>(null)

  const loadSnapshot = useCallback(async () => {
    setLoading(true)
    try {
      const [ctrl, tRes, first] = await Promise.all([
        api<{ rounds?: RoundInfo[]; batches?: BatchInfo[]; runs?: LiveRun[] }>('/control'),
        api<{ items?: SchedulerTask[] }>('/tasks').catch(() => ({ items: [] })),
        api<{ state?: string; error?: string }>('/control/first-run').catch(() => ({})),
      ])
      const rList = ctrl.rounds || []
      setRounds(rList)
      const roundId = selectedRound || rList[0]?.id || ''
      if (!selectedRound && roundId) setSelectedRound(roundId)
      setBatches(ctrl.batches || [])
      setRuns(ctrl.runs || [])
      setTasks(tRes.items || [])
      setFirstRunState(first)
      setIntervalDrafts((prev) => {
        const next = { ...prev }
        for (const t of tRes.items || []) {
          if (next[t.id] === undefined) next[t.id] = t.interval_seconds
        }
        return next
      })
      if (roundId) {
        const [iRes, aRes] = await Promise.all([
          api<{ items?: ControlItem[] }>(`/control/items?round_id=${encodeURIComponent(roundId)}&limit=100`).catch(
            () => ({ items: [] }),
          ),
          api<{ artifacts?: ArtifactRow[]; items?: ArtifactRow[] }>(
            `/control/artifacts?round_id=${encodeURIComponent(roundId)}&limit=100`,
          ).catch(() => ({ artifacts: [] as ArtifactRow[], items: [] as ArtifactRow[] })),
        ])
        setItems(iRes.items || [])
        setArtifacts(aRes.artifacts || aRes.items || [])
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [selectedRound, toast])

  useEffect(() => {
    void loadSnapshot()
  }, [loadSnapshot])

  useEffect(() => {
    if (!autoPoll) return
    const timer = setInterval(() => {
      if (!document.hidden) void loadSnapshot()
    }, 3000)
    return () => clearInterval(timer)
  }, [autoPoll, loadSnapshot])

  const triggerTask = async (id: string) => {
    try {
      await api(`/tasks/${encodeURIComponent(id)}/trigger`, { method: 'POST', body: {} })
      toast('已提交手动信息刷新', 'success')
      void loadSnapshot()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const updateTask = async (t: SchedulerTask, enabled: boolean) => {
    try {
      await api(`/tasks/${encodeURIComponent(t.id)}`, {
        method: 'PUT',
        body: { enabled, interval_seconds: intervalDrafts[t.id] || t.interval_seconds },
      })
      toast(`已${enabled ? '启用' : '暂停'}定时任务`, 'success')
      void loadSnapshot()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const startRound = async () => {
    if (!selectedRound) return
    try {
      const res = await api<{ accepted?: number }>('/control/start', {
        method: 'POST',
        body: { round_id: selectedRound },
      })
      toast(`已加入处理队列：${res.accepted ?? 0} 个批次`, 'success')
      void loadSnapshot()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const runningItems = items.filter((i) => ['RUNNING', 'PENDING'].includes(i.status)).length
  const doneItems = items.filter((i) => ['COMPLETED', 'IGNORED'].includes(i.status)).length
  const issueItems = items.filter((i) => ['FAILED', 'PARTIAL', 'NEEDS_USER_INPUT'].includes(i.status)).length
  const progressPct = items.length ? Math.round(((doneItems + issueItems) / items.length) * 100) : 0

  const filteredItems = items.filter((it) => {
    if (itemFilter && it.status !== itemFilter) return false
    if (itemSearch.trim()) {
      const q = itemSearch.trim().toLowerCase()
      return `${it.title || ''} ${it.source || ''} ${it.reason || ''}`.toLowerCase().includes(q)
    }
    return true
  })

  const currentRoundObj = rounds.find((r) => r.id === selectedRound)

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">运行与结果</h1>
          <p className="text-sm text-muted-foreground">追踪采集时钟、受控批次、Agent 实时执行与业务产物。</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <Switch checked={autoPoll} onCheckedChange={setAutoPoll} />
            每 3 秒自动刷新
          </label>
          <Badge variant={firstRunState.state === 'succeeded' ? 'success' : 'secondary'}>
            {firstRunState.state === 'succeeded' ? '自动增量就绪' : firstRunState.state || '首次运行状态'}
          </Badge>
          <Button variant="secondary" size="sm" onClick={() => void loadSnapshot()} disabled={loading}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
            刷新
          </Button>
        </div>
      </div>

      {/* 4 KPI Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Layers className="size-3.5 text-blue-500" /> 本轮独立事项
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{items.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Activity className="size-3.5 text-amber-500" /> 等待 / 执行中
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{runningItems}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5 text-emerald-500" /> 已完成 / 忽略
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{doneItems}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 text-red-500" /> 需要关注
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{issueItems}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="items">逐项处理 ({items.length})</TabsTrigger>
          <TabsTrigger value="live">运行现场 ({runs.length})</TabsTrigger>
          <TabsTrigger value="results">生成的结果 ({artifacts.length})</TabsTrigger>
          <TabsTrigger value="collection">采集时钟与批次</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={selectedRound} onValueChange={setSelectedRound}>
                    <SelectTrigger className="w-72">
                      <SelectValue placeholder="选择采集轮次" />
                    </SelectTrigger>
                    <SelectContent>
                      {rounds.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {formatTime(r.started_at)} · {r.status} ({shortId(r.id, 8)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button size="sm" onClick={() => void startRound()} disabled={!selectedRound}>
                    <Play className="size-3.5" />
                    启动本轮处理
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="搜索标题或来源..."
                    className="w-48"
                  />
                  <Select value={itemFilter} onValueChange={setItemFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="全部状态" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">全部状态</SelectItem>
                      <SelectItem value="RUNNING">执行中</SelectItem>
                      <SelectItem value="PENDING">等待中</SelectItem>
                      <SelectItem value="COMPLETED">已完成</SelectItem>
                      <SelectItem value="IGNORED">已忽略</SelectItem>
                      <SelectItem value="FAILED">失败</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden mt-3">
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>事项标题</TableHead>
                    <TableHead>来源</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>更新时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((it) => (
                    <TableRow
                      key={it.item_id}
                      className="cursor-pointer"
                      onClick={async () => {
                        try {
                          const d = await api(`/control/items/${encodeURIComponent(it.item_id)}`)
                          setSheetDetail({ title: it.title || '事项详情', data: d })
                        } catch (e) {
                          toast((e as Error).message, 'error')
                        }
                      }}
                    >
                      <TableCell className="max-w-md">
                        <div className="font-medium truncate">{it.title || shortId(it.item_id)}</div>
                        {it.reason && <div className="text-xs text-muted-foreground truncate mt-0.5">{it.reason}</div>}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{it.source || '—'}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            it.status === 'COMPLETED'
                              ? 'success'
                              : it.status === 'FAILED'
                                ? 'destructive'
                                : it.status === 'RUNNING'
                                  ? 'info'
                                  : 'secondary'
                          }
                        >
                          {it.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{formatTime(it.updated_at)}</TableCell>
                    </TableRow>
                  ))}
                  {filteredItems.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                        本轮暂无匹配事项
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="live">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent / 工作流</TableHead>
                <TableHead>运行状态</TableHead>
                <TableHead>业务状态</TableHead>
                <TableHead>轮次 / 工具</TableHead>
                <TableHead>最近工具</TableHead>
                <TableHead>开始时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow
                  key={r.run_id}
                  className="cursor-pointer"
                  onClick={async () => {
                    try {
                      const d = await api(`/control/runs/${encodeURIComponent(r.run_id)}`)
                      setSheetDetail({ title: `${r.agent_name || 'Agent'} · 运行详情`, data: d })
                    } catch (e) {
                      toast((e as Error).message, 'error')
                    }
                  }}
                >
                  <TableCell>
                    <div className="font-medium">{r.agent_name || 'Agent'}</div>
                    {r.workflow_name && <div className="text-xs text-muted-foreground">{r.workflow_name}</div>}
                  </TableCell>
                  <TableCell>
                    <Badge variant={r.state === 'succeeded' ? 'success' : r.state === 'failed' ? 'destructive' : 'info'}>
                      {r.state}
                    </Badge>
                  </TableCell>
                  <TableCell>{r.business_status ? <Badge variant="outline">{r.business_status}</Badge> : '—'}</TableCell>
                  <TableCell>
                    {r.model_calls ?? 0} / {r.tool_calls ?? 0}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{r.last_tool || '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{formatTime(r.started_at)}</TableCell>
                </TableRow>
              ))}
              {runs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    暂无运行记录
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="results">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {artifacts.map((a, idx) => (
              <Card
                key={a.artifact_id || idx}
                className="cursor-pointer"
                onClick={() => setSheetDetail({ title: a.title || a.type || '产物详情', data: a })}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="info">
                      <Sparkles className="size-3" />
                      {a.type || a.kind || 'ARTIFACT'}
                    </Badge>
                  </div>
                  <CardTitle className="text-base mt-2">{a.title || '未命名产物'}</CardTitle>
                  {a.description && <CardDescription className="line-clamp-2">{a.description}</CardDescription>}
                </CardHeader>
                {typeof a.data === 'string' && (
                  <CardContent>
                    <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-wrap">{a.data}</p>
                  </CardContent>
                )}
              </Card>
            ))}
            {artifacts.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
                本轮暂无业务产物
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="collection" className="space-y-5">
          {/* Scheduler Clock & Manual Refresh */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Timer className="size-4 text-muted-foreground" />
                采集时钟与手动刷新
              </CardTitle>
              <CardDescription>控制后台周期拉取间隔，或立即触发一轮多平台增量采集。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/20 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{t.name}</span>
                      <Badge variant={t.running ? 'info' : t.enabled ? 'success' : 'secondary'}>
                        {t.running ? '采集中' : t.pending ? '排队中' : t.enabled ? '已启用' : '已暂停'}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" /> 下次：{formatTime(t.next_run)}
                      </span>
                      <span>最近完成：{formatTime(t.last_finished)}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="number"
                      min={60}
                      max={86400}
                      value={intervalDrafts[t.id] ?? t.interval_seconds}
                      onChange={(e) =>
                        setIntervalDrafts((p) => ({ ...p, [t.id]: Number(e.target.value) || 600 }))
                      }
                      className="w-24"
                    />
                    <span className="text-xs text-muted-foreground">秒</span>
                    <Switch checked={t.enabled} onCheckedChange={(checked) => void updateTask(t, checked)} />
                    <Button
                      size="sm"
                      disabled={t.running || t.pending}
                      onClick={() => void triggerTask(t.id)}
                    >
                      <RefreshCw className={t.running ? 'size-3.5 animate-spin' : 'size-3.5'} />
                      立即刷新信息
                    </Button>
                  </div>
                </div>
              ))}
              {tasks.length === 0 && (
                <div className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
                  尚未配置采集服务（请确认后端未以 API_ONLY=true 启动）
                </div>
              )}
            </CardContent>
          </Card>

          {/* Platform Results Summary */}
          {currentRoundObj?.results && currentRoundObj.results.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {currentRoundObj.results.map((pr, idx) => (
                <Card key={idx}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm uppercase">{pr.source}</CardTitle>
                      <Badge variant={pr.failed ? 'destructive' : 'success'}>{pr.status}</Badge>
                    </div>
                    <CardDescription className="tabular-nums pt-1">
                      新增 +{pr.created ?? 0} · 更新 {pr.updated ?? 0} · 失败 {pr.failed ?? 0}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          )}

          {/* Batches Table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>批次队列（{batches.length}）</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>批次 ID</TableHead>
                    <TableHead>来源</TableHead>
                    <TableHead>变化数</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>尝试次数</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.slice(0, 30).map((b) => (
                    <TableRow
                      key={b.id}
                      className="cursor-pointer"
                      onClick={async () => {
                        try {
                          const d = await api(`/control/batches/${encodeURIComponent(b.id)}`)
                          setSheetDetail({ title: `批次详情 · ${shortId(b.id)}`, data: d })
                        } catch (e) {
                          toast((e as Error).message, 'error')
                        }
                      }}
                    >
                      <TableCell className="font-mono text-xs">{shortId(b.id, 12)}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{b.source}</Badge>
                      </TableCell>
                      <TableCell>{b.change_count ?? 0}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            b.status === 'succeeded' || b.status === 'ignored'
                              ? 'success'
                              : b.status === 'failed'
                                ? 'destructive'
                                : 'info'
                          }
                        >
                          {b.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{b.attempts ?? 0}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!sheetDetail} onOpenChange={(o) => !o && setSheetDetail(null)}>
        <SheetContent>
          <DialogHeader>
            <DialogTitle>{sheetDetail?.title}</DialogTitle>
            <DialogDescription>实时控制面详细审计数据</DialogDescription>
          </DialogHeader>
          <pre className="rounded-lg border bg-muted/40 p-4 text-xs font-mono whitespace-pre-wrap break-all overflow-auto flex-1">
            {sheetDetail ? JSON.stringify(sheetDetail.data, null, 2) : ''}
          </pre>
        </SheetContent>
      </Dialog>
    </div>
  )
}
