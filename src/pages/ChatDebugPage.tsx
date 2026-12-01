import { useCallback, useEffect, useState } from 'react'
import { Bot, ChevronDown, ChevronRight, Loader2, MessageSquarePlus, RefreshCw, Send, User } from 'lucide-react'
import { api } from '@/lib/api'
import { formatDuration } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'

type TraceStep = {
  run_id: string
  role: string
  workflow?: string
  stage: string
  tool?: string
  label: string
  elapsed_ms: number
}

type TurnTrace = {
  turn_id: string
  active: boolean
  elapsed_ms: number
  steps: TraceStep[]
}

type ChatTurn = {
  turn_id: string
  kind: string
  message: string
  state: string
  output?: { text?: string; cards?: unknown[]; interaction?: { question_id?: string; question?: string } | null }
  trace?: TurnTrace
}

export function ChatDebugPage() {
  const toast = useToast()
  const [threadId, setThreadId] = useState('')
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [activeTrace, setActiveTrace] = useState<TurnTrace | null>(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [openTraces, setOpenTraces] = useState<Record<string, boolean>>({})

  const ensureThread = useCallback(async () => {
    if (threadId) return threadId
    const res = await api<{ thread_id: string }>('/chat/threads', { method: 'POST', body: {} })
    setThreadId(res.thread_id)
    return res.thread_id
  }, [threadId])

  const loadThread = useCallback(async (id: string) => {
    if (!id) return
    const res = await api<{ turns?: ChatTurn[]; active_trace?: TurnTrace | null; turn_traces?: Record<string, TurnTrace> }>(
      `/chat/threads/${encodeURIComponent(id)}`,
    )
    const traces = res.turn_traces || {}
    setTurns((res.turns || []).map((t) => ({ ...t, trace: t.trace || traces[t.turn_id] })))
    setActiveTrace(res.active_trace || null)
  }, [])

  useEffect(() => {
    if (!sending || !threadId) return
    const timer = setInterval(() => {
      void loadThread(threadId).catch(() => {})
    }, 900)
    return () => clearInterval(timer)
  }, [sending, threadId, loadThread])

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || sending) return
    const text = input.trim()
    setInput('')
    setSending(true)
    try {
      const id = await ensureThread()
      const turn = await api<ChatTurn>(`/chat/threads/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        body: { message: text, request_id: crypto.randomUUID() },
      })
      setTurns((prev) => [...prev.filter((t) => t.turn_id !== turn.turn_id), turn])
      setActiveTrace(null)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-5 animate-fade-up max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Chat 调试台</h1>
          <p className="text-sm text-muted-foreground">
            直连真实 ChB 对话接口与实时执行轨迹（可能触发 Worker、Learner 及真实写入）。
          </p>
        </div>
        <div className="flex gap-2">
          {threadId && (
            <Button variant="outline" size="sm" onClick={() => void loadThread(threadId)}>
              <RefreshCw className="size-3.5" />
              刷新
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setThreadId('')
              setTurns([])
              setActiveTrace(null)
            }}
          >
            <MessageSquarePlus className="size-4" />
            新会话
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3 border-b">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">会话记录</CardTitle>
            <CardDescription className="font-mono text-xs">{threadId || '发送首条消息自动创建'}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="space-y-3 max-h-[52vh] overflow-y-auto pr-1">
            {turns.length === 0 && !sending && (
              <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                输入问题测试真实的 Chat → Worker → Learner 执行链路
              </div>
            )}
            {turns.map((t) => (
              <div key={t.turn_id} className="space-y-2.5">
                <div className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">
                    <div className="flex items-center gap-1.5 text-[11px] opacity-75 mb-1">
                      <User className="size-3" /> 用户
                    </div>
                    <div className="whitespace-pre-wrap">{t.message}</div>
                  </div>
                </div>
                {t.output?.text && (
                  <div className="flex justify-start">
                    <div className="max-w-[88%] rounded-2xl rounded-tl-sm border bg-muted/30 px-4 py-3 text-sm space-y-2">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Bot className="size-3.5" />
                        <span>Chat 助手</span>
                        <Badge variant="outline">{t.state}</Badge>
                      </div>
                      <div className="whitespace-pre-wrap leading-relaxed">{t.output.text}</div>
                      {t.trace && t.trace.steps.length > 0 && (
                        <div className="pt-1 border-t">
                          <button
                            type="button"
                            onClick={() => setOpenTraces((p) => ({ ...p, [t.turn_id]: !p[t.turn_id] }))}
                            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            {openTraces[t.turn_id] ? (
                              <ChevronDown className="size-3.5" />
                            ) : (
                              <ChevronRight className="size-3.5" />
                            )}
                            执行轨迹 · {t.trace.steps.length} 步 · {formatDuration(t.trace.elapsed_ms)}
                          </button>
                          {openTraces[t.turn_id] && (
                            <div className="mt-2 space-y-1 pl-2 border-l-2 border-border">
                              {t.trace.steps.map((s, idx) => (
                                <div key={idx} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                  <span className="truncate">{s.label}</span>
                                  <span className="tabular-nums shrink-0">{formatDuration(s.elapsed_ms)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-xs space-y-2">
                <div className="flex items-center gap-2 font-medium text-blue-700">
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>正在实时执行...</span>
                  {activeTrace && <span className="tabular-nums">{formatDuration(activeTrace.elapsed_ms)}</span>}
                </div>
                {activeTrace?.steps?.slice(-5).map((s, i) => (
                  <div key={i} className="text-blue-700/80 pl-5 truncate">
                    • {s.label}
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={sendMessage} className="space-y-3 pt-2 border-t">
            <Textarea
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="例如：帮我查一下《工程图学与计算机绘图》还有哪些未截止的作业？"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void sendMessage(e)
              }}
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Ctrl/⌘ + Enter 快速发送</span>
              <Button type="submit" disabled={sending || !input.trim()}>
                <Send className="size-4" />
                发送消息
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
