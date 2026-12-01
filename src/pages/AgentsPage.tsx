import { useCallback, useEffect, useState } from 'react'
import { Bot, Brain, Cpu, Play, Plus, RefreshCw, Save, Settings2, Sparkles, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDuration, formatTime, shortId } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogDescription, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'

type ProviderSettings = {
  name: string
  base_url: string
  api_protocol?: string
  default_model: string
  default_reasoning_effort?: string
  api_key?: string
  has_api_key?: boolean
  timeout_seconds: number
  max_concurrent: number
  retries: number
}

type FrameworkSettings = {
  version: number
  default_provider: string
  providers: ProviderSettings[]
  search?: {
    base_url: string
    has_api_key?: boolean
    timeout_seconds: number
    retries: number
  }
}

type AgentInstance = {
  id: string
  name: string
  agent_type: string
  status: string
  system_prompt?: string
  enabled_tools?: string[]
  model_config?: {
    provider?: string
    mode?: string
    model?: string
    parameters?: Record<string, unknown>
  }
  limits?: {
    unlimited?: boolean
    max_concurrent?: number
    model_calls?: number
    tool_calls?: number
  }
}

type RunRecord = {
  run_id: string
  status: string
  stop_reason?: string
  duration_ms?: number
  model_calls?: number
  tool_calls?: number
  started_at?: string
  output?: string
  usage?: { prompt_tokens?: number; completion_tokens?: number }
  output_corrections?: Array<{ code?: string }>
  tool_executions?: Array<{ name?: string; duration_ms?: number; error?: { code?: string; message?: string } }>
}

type MemoryItem = {
  id: string
  title?: string
  summary?: string
  content?: string
  visibility?: string
  kind?: string
  level?: string
  status?: string
  updated_at?: string
}

type WorkflowItem = {
  id: string
  name: string
  status: string
  version: number
  updated_at?: string
}

export function AgentsPage() {
  const toast = useToast()
  const [tab, setTab] = useState('instances')
  const [loading, setLoading] = useState(false)
  const [settings, setSettings] = useState<FrameworkSettings | null>(null)
  const [agents, setAgents] = useState<AgentInstance[]>([])
  const [workflows, setWorkflows] = useState<WorkflowItem[]>([])
  const [selectedAgentId, setSelectedAgentId] = useState('')
  const [runs, setRuns] = useState<RunRecord[]>([])
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [memQuery, setMemQuery] = useState('')
  const [sheetRun, setSheetRun] = useState<RunRecord | null>(null)
  const [testInput, setTestInput] = useState('请返回你的当前角色与可用工具简述。')
  const [testRunning, setTestRunning] = useState(false)
  const [testOutput, setTestOutput] = useState('')

  // Prompt & reasoning quick editor
  const [editPrompt, setEditPrompt] = useState('')
  const [editEffort, setEditEffort] = useState('inherit')
  const [editMaxConc, setEditMaxConc] = useState(4)
  const [savingAgent, setSavingAgent] = useState(false)

  const loadOverview = useCallback(async () => {
    setLoading(true)
    try {
      const [sRes, aRes, wRes] = await Promise.all([
        api<FrameworkSettings>('/agents/settings'),
        api<{ items?: AgentInstance[] }>('/agents/instances'),
        api<{ items?: WorkflowItem[] }>('/agents/workflows').catch(() => ({ items: [] })),
      ])
      setSettings(sRes)
      const list = aRes.items || []
      setAgents(list)
      setWorkflows(wRes.items || [])
      if (!selectedAgentId && list.length > 0) {
        const preferred = list.find((a) => a.agent_type === 'worker') || list[0]
        setSelectedAgentId(preferred.id)
      }
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [selectedAgentId, toast])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview])

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || null

  useEffect(() => {
    if (!selectedAgent) return
    setEditPrompt(selectedAgent.system_prompt || '')
    const re = selectedAgent.model_config?.parameters?.reasoning_effort
    setEditEffort(re === undefined ? 'inherit' : re === null ? 'off' : String(re))
    setEditMaxConc(selectedAgent.limits?.max_concurrent || 4)
  }, [selectedAgent])

  const loadAgentDetails = useCallback(async () => {
    if (!selectedAgentId) return
    try {
      const [rRes, mRes] = await Promise.all([
        api<{ items?: RunRecord[] }>(`/agents/instances/${encodeURIComponent(selectedAgentId)}/runs?limit=25`).catch(
          () => ({ items: [] }),
        ),
        api<{ items?: MemoryItem[] }>(
          `/agents/instances/${encodeURIComponent(selectedAgentId)}/memories?limit=50${memQuery.trim() ? `&q=${encodeURIComponent(memQuery.trim())}` : ''}`,
        ).catch(() => ({ items: [] })),
      ])
      setRuns(rRes.items || [])
      setMemories(mRes.items || [])
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }, [selectedAgentId, memQuery, toast])

  useEffect(() => {
    void loadAgentDetails()
  }, [loadAgentDetails])

  const saveAgentQuick = async () => {
    if (!selectedAgent) return
    setSavingAgent(true)
    try {
      const params: Record<string, unknown> = { ...(selectedAgent.model_config?.parameters || {}) }
      if (editEffort === 'inherit') delete params.reasoning_effort
      else if (editEffort === 'off') params.reasoning_effort = null
      else params.reasoning_effort = editEffort
      await api(`/agents/instances/${encodeURIComponent(selectedAgent.id)}`, {
        method: 'PUT',
        body: {
          ...selectedAgent,
          system_prompt: editPrompt,
          model_config: { ...(selectedAgent.model_config || {}), parameters: params },
          limits: { ...(selectedAgent.limits || {}), max_concurrent: editMaxConc },
        },
      })
      toast(`已保存 ${selectedAgent.name}`, 'success')
      void loadOverview()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setSavingAgent(false)
    }
  }

  const runManualTest = async () => {
    if (!selectedAgent) return
    setTestRunning(true)
    setTestOutput('正在运行...')
    try {
      let parsed: unknown = testInput
      try {
        parsed = JSON.parse(testInput)
      } catch {
        parsed = { message: testInput }
      }
      const res = await api<{ output?: string; run_id?: string }>(
        `/agents/instances/${encodeURIComponent(selectedAgent.id)}/runs`,
        { method: 'POST', body: { input: parsed } },
      )
      setTestOutput(res.output || JSON.stringify(res, null, 2))
      toast('试运行完成', 'success')
      void loadAgentDetails()
    } catch (e) {
      setTestOutput(`错误：${(e as Error).message}`)
      toast((e as Error).message, 'error')
    } finally {
      setTestRunning(false)
    }
  }

  const saveSettings = async () => {
    if (!settings) return
    try {
      const saved = await api<FrameworkSettings>('/agents/settings', { method: 'PUT', body: settings })
      setSettings(saved)
      toast(`框架配置已保存（v${saved.version}）`, 'success')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">智能体与模型配置</h1>
          <p className="text-sm text-muted-foreground">
            管理五角色实例、系统提示词、运行遥测、记忆空间与加密模型网关。
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadOverview()} disabled={loading}>
          <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
          刷新
        </Button>
      </div>

      {/* Top KPI summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Bot className="size-3.5" /> 智能体实例
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">{agents.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Sparkles className="size-3.5" /> 活跃课程 Workflow
            </CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {workflows.filter((w) => w.status === 'active').length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Cpu className="size-3.5" /> 默认模型服务
            </CardDescription>
            <CardTitle className="text-lg truncate">
              {settings?.default_provider || '—'}{' '}
              <span className="text-xs font-normal text-muted-foreground">
                ({settings?.providers.find((p) => p.name === settings.default_provider)?.default_model || ''})
              </span>
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="instances">智能体与运行遥测</TabsTrigger>
          <TabsTrigger value="memories">记忆与 Workflow ({workflows.length})</TabsTrigger>
          <TabsTrigger value="settings">模型服务与搜索配置</TabsTrigger>
        </TabsList>

        <TabsContent value="instances" className="space-y-5">
          {/* Role selector chips */}
          <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {agents.map((a) => {
              const active = a.id === selectedAgentId
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAgentId(a.id)}
                  className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'bg-card hover:bg-muted/50 text-card-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm uppercase tracking-wide">{a.agent_type}</span>
                    <span
                      className={`inline-block size-2 rounded-full ${a.status === 'enabled' ? 'bg-emerald-400' : 'bg-zinc-400'}`}
                    />
                  </div>
                  <div className={`text-xs mt-1 truncate ${active ? 'opacity-85' : 'text-muted-foreground'}`}>
                    {a.name}
                  </div>
                  <div className={`text-[11px] mt-1 font-mono ${active ? 'opacity-70' : 'text-muted-foreground'}`}>
                    {a.enabled_tools?.length || 0} 工具 · 并发 {a.limits?.max_concurrent || 1}
                  </div>
                </button>
              )
            })}
          </div>

          {selectedAgent && (
            <div className="grid gap-5 lg:grid-cols-12 items-start">
              <Card className="lg:col-span-7">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle>{selectedAgent.name}</CardTitle>
                      <CardDescription className="font-mono text-xs mt-0.5">
                        ID: {selectedAgent.id} · 角色: {selectedAgent.agent_type}
                      </CardDescription>
                    </div>
                    <Button size="sm" onClick={() => void saveAgentQuick()} disabled={savingAgent}>
                      <Save className="size-4" />
                      保存修改
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>思考强度（reasoning_effort）</Label>
                      <Select value={editEffort} onValueChange={setEditEffort}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="inherit">继承模型服务默认</SelectItem>
                          <SelectItem value="none">关闭思考 (none)</SelectItem>
                          <SelectItem value="off">显式关闭 (null)</SelectItem>
                          <SelectItem value="low">低 (low)</SelectItem>
                          <SelectItem value="high">高 (high)</SelectItem>
                          <SelectItem value="max">最高 (max)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>最大并发数</Label>
                      <Input
                        type="number"
                        min={1}
                        max={32}
                        value={editMaxConc}
                        onChange={(e) => setEditMaxConc(Number(e.target.value) || 1)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>系统提示词</Label>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {editPrompt.length.toLocaleString()} 字符
                      </span>
                    </div>
                    <Textarea
                      rows={10}
                      value={editPrompt}
                      onChange={(e) => setEditPrompt(e.target.value)}
                      className="font-mono text-xs leading-relaxed"
                    />
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <Play className="size-4 text-muted-foreground" />
                    快速试运行
                  </CardTitle>
                  <CardDescription>使用当前持久化记忆与真实模型执行一次测试运行。</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Textarea
                    rows={4}
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    placeholder="输入测试消息或 JSON..."
                  />
                  <Button size="sm" onClick={() => void runManualTest()} disabled={testRunning}>
                    <Play className="size-3.5" />
                    {testRunning ? '运行中...' : '运行一次'}
                  </Button>
                  {testOutput && (
                    <pre className="max-h-60 overflow-auto rounded-lg border bg-muted/40 p-3 text-xs font-mono whitespace-pre-wrap break-all">
                      {testOutput}
                    </pre>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Run Telemetry Table */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>最近运行遥测（{selectedAgent?.agent_type || '—'}）</CardTitle>
                  <CardDescription>点击任意记录在右侧抽屉查看完整工具调用耗时与模型输出。</CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={() => void loadAgentDetails()}>
                  <RefreshCw className="size-3.5" />
                  刷新记录
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Run ID</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>耗时</TableHead>
                    <TableHead>轮次 / 工具</TableHead>
                    <TableHead>Prompt / Completion Tokens</TableHead>
                    <TableHead>校正</TableHead>
                    <TableHead>开始时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.map((r) => (
                    <TableRow key={r.run_id} className="cursor-pointer" onClick={() => setSheetRun(r)}>
                      <TableCell className="font-mono text-xs">{shortId(r.run_id, 10)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            r.status === 'succeeded'
                              ? 'success'
                              : r.status === 'running'
                                ? 'info'
                                : 'destructive'
                          }
                        >
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium">{formatDuration(r.duration_ms)}</TableCell>
                      <TableCell>
                        {r.model_calls ?? 0} / {r.tool_calls ?? 0}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {(r.usage?.prompt_tokens || 0).toLocaleString()} /{' '}
                        {(r.usage?.completion_tokens || 0).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        {(r.output_corrections?.length || 0) > 0 ? (
                          <Badge variant="warning">{r.output_corrections!.length}</Badge>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{formatTime(r.started_at)}</TableCell>
                    </TableRow>
                  ))}
                  {runs.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                        暂无运行记录
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="memories" className="space-y-5">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>课程 Workflow ({workflows.length})</CardTitle>
              <CardDescription>每个 Workflow 绑定独立课程画像与私有记忆空间。</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {workflows.map((w) => (
                  <div key={w.id} className="rounded-lg border p-3 bg-card hover:bg-muted/30 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm truncate">{w.name}</span>
                      <Badge variant={w.status === 'active' ? 'success' : 'secondary'}>
                        v{w.version}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground font-mono mt-1">{shortId(w.id, 14)}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Brain className="size-4 text-muted-foreground" />
                    结构化记忆（{selectedAgent?.agent_type || '—'}）
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={memQuery}
                    onChange={(e) => setMemQuery(e.target.value)}
                    placeholder="搜索记忆标题或正文..."
                    className="w-56"
                  />
                  <Button variant="outline" size="sm" onClick={() => void loadAgentDetails()}>
                    检索
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>标题与摘要</TableHead>
                    <TableHead>可见性 / 类型</TableHead>
                    <TableHead>状态</TableHead>
                    <TableHead>更新时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {memories.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="max-w-lg">
                        <div className="font-medium text-sm">{m.title || '（无标题）'}</div>
                        <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                          {m.summary || m.content || ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Badge variant="outline">{m.visibility || 'PRI'}</Badge>
                          <Badge variant="secondary">{m.kind || 'BASE'}</Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={m.status === 'active' ? 'success' : 'secondary'}>{m.status || 'active'}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{formatTime(m.updated_at)}</TableCell>
                    </TableRow>
                  ))}
                  {memories.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                        暂无匹配记忆
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings" className="space-y-4">
          {settings && (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Settings2 className="size-4 text-muted-foreground" />
                      模型提供商配置（v{settings.version}）
                    </CardTitle>
                    <CardDescription>API Key 留空将保留服务端已加密存储的密钥。</CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setSettings({
                          ...settings,
                          providers: [
                            ...settings.providers,
                            {
                              name: `provider-${settings.providers.length + 1}`,
                              base_url: 'https://api.openai.com/v1',
                              api_protocol: 'chat_completions',
                              default_model: '',
                              default_reasoning_effort: '',
                              timeout_seconds: 180,
                              max_concurrent: 8,
                              retries: 2,
                            },
                          ],
                        })
                      }
                    >
                      <Plus className="size-4" />
                      添加 Provider
                    </Button>
                    <Button size="sm" onClick={() => void saveSettings()}>
                      <Save className="size-4" />
                      保存框架配置
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="max-w-sm space-y-1.5">
                  <Label>默认模型提供商</Label>
                  <Select
                    value={settings.default_provider}
                    onValueChange={(v) => setSettings({ ...settings, default_provider: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="选择默认提供商" />
                    </SelectTrigger>
                    <SelectContent>
                      {settings.providers.map((p) => (
                        <SelectItem key={p.name} value={p.name}>
                          {p.name} ({p.default_model})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-4">
                  {settings.providers.map((p, idx) => (
                    <div key={idx} className="rounded-xl border bg-muted/20 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{p.name}</span>
                          {p.name === settings.default_provider && <Badge variant="info">默认</Badge>}
                          {p.has_api_key && <Badge variant="success">已存密钥</Badge>}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive"
                          onClick={() =>
                            setSettings({
                              ...settings,
                              providers: settings.providers.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1">
                          <Label>名称</Label>
                          <Input
                            value={p.name}
                            onChange={(e) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, name: e.target.value }
                              setSettings({ ...settings, providers: next })
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>默认模型</Label>
                          <Input
                            value={p.default_model}
                            onChange={(e) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, default_model: e.target.value }
                              setSettings({ ...settings, providers: next })
                            }}
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label>Base URL</Label>
                          <Input
                            value={p.base_url}
                            onChange={(e) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, base_url: e.target.value }
                              setSettings({ ...settings, providers: next })
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>默认思考档位</Label>
                          <Select
                            value={p.default_reasoning_effort || ''}
                            onValueChange={(v) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, default_reasoning_effort: v }
                              setSettings({ ...settings, providers: next })
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="">跟随模型默认</SelectItem>
                              <SelectItem value="none">关闭思考 (none)</SelectItem>
                              <SelectItem value="off">显式关闭 (null)</SelectItem>
                              <SelectItem value="low">低 (low)</SelectItem>
                              <SelectItem value="high">高 (high)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label>最大并发</Label>
                          <Input
                            type="number"
                            min={1}
                            max={64}
                            value={p.max_concurrent}
                            onChange={(e) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, max_concurrent: Number(e.target.value) || 1 }
                              setSettings({ ...settings, providers: next })
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>超时（秒）</Label>
                          <Input
                            type="number"
                            min={5}
                            max={600}
                            value={p.timeout_seconds}
                            onChange={(e) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, timeout_seconds: Number(e.target.value) || 60 }
                              setSettings({ ...settings, providers: next })
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label>替换 API Key（留空保留）</Label>
                          <Input
                            type="password"
                            placeholder="••••••••"
                            value={p.api_key || ''}
                            onChange={(e) => {
                              const next = [...settings.providers]
                              next[idx] = { ...p, api_key: e.target.value }
                              setSettings({ ...settings, providers: next })
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Run Detail Sheet */}
      <Dialog open={!!sheetRun} onOpenChange={(o) => !o && setSheetRun(null)}>
        <SheetContent>
          <DialogHeader>
            <DialogTitle>运行详情 · {shortId(sheetRun?.run_id, 12)}</DialogTitle>
            <DialogDescription>
              状态：{sheetRun?.status} · 耗时：{formatDuration(sheetRun?.duration_ms)} · 轮次：{sheetRun?.model_calls}
            </DialogDescription>
          </DialogHeader>
          {sheetRun?.tool_executions && sheetRun.tool_executions.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">工具执行明细</div>
              <div className="space-y-1.5">
                {sheetRun.tool_executions.map((te, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-medium">{te.name}</span>
                    <div className="flex items-center gap-2">
                      {te.error && <Badge variant="destructive">{te.error.code}</Badge>}
                      <span className="text-muted-foreground tabular-nums">{te.duration_ms ?? 0} ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="space-y-2 flex-1 min-h-0 flex flex-col">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">完整运行记录 JSON</div>
            <pre className="rounded-lg border bg-muted/40 p-4 text-xs font-mono whitespace-pre-wrap break-all overflow-auto flex-1">
              {sheetRun ? JSON.stringify(sheetRun, null, 2) : ''}
            </pre>
          </div>
        </SheetContent>
      </Dialog>
    </div>
  )
}
