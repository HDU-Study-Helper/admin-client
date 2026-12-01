import { useCallback, useEffect, useState } from 'react'
import { BookOpen, ChevronDown, ChevronRight, ExternalLink, FileText, RefreshCw, Save, Search, ShieldBan } from 'lucide-react'
import { api } from '@/lib/api'
import { formatTime } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogDescription, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'

type TreeNode = {
  label: string
  count?: number
  offering?: number
  item?: number
  children?: TreeNode[]
}

type Offering = {
  offering_id: string
  source: string
  connection_id: string
  course_ref?: string
  name?: string
  teacher?: string
  native_class_id?: string
  native_term_id?: string
  description?: string
}

type AcademicItem = {
  id?: string
  kind?: string
  course_name?: string
  title?: string
  status?: string
  text?: string
  author?: string
  observed_at?: string
  deadline?: { value?: string; date?: string; raw?: string }
  deadline_at?: string
}

type PolicyResp = {
  version: number
  excluded?: Array<{ source?: string; connection_id?: string; course_ref?: string; course_name?: string }>
}

const KIND_LABELS: Record<string, string> = {
  assignment: '作业',
  exam: '考试',
  notice: '通知',
  discussion: '讨论',
  material: '资料',
  chapter: '章节',
  lesson: '课时',
  progress: '进度',
}

function TreeBranch({
  node,
  offerings,
  items,
  onSelect,
  depth = 0,
}: {
  node: TreeNode
  offerings: Offering[]
  items: AcademicItem[]
  onSelect: (title: string, payload: unknown) => void
  depth?: number
}) {
  const [open, setOpen] = useState(depth < 1)
  const hasChildren = (node.children?.length || 0) > 0
  const handlePick = () => {
    if (node.offering !== undefined && offerings[node.offering]) {
      const o = offerings[node.offering]
      onSelect(o.name || node.label, o)
    } else if (node.item !== undefined && items[node.item]) {
      const it = items[node.item]
      onSelect(it.title || node.label, it)
    }
  }
  return (
    <div className={depth > 0 ? 'ml-4 border-l border-border/70 pl-2.5' : ''}>
      <div className="flex items-center gap-1 rounded-md py-1 px-1.5 hover:bg-muted/60 transition-colors">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          </button>
        ) : (
          <FileText className="size-3.5 ml-1 text-muted-foreground shrink-0" />
        )}
        <button
          type="button"
          onClick={() => {
            if (hasChildren) setOpen((v) => !v)
            handlePick()
          }}
          className="flex-1 text-left text-xs sm:text-sm truncate hover:text-primary cursor-pointer"
        >
          {node.label}
        </button>
        {typeof node.count === 'number' && (
          <span className="text-[11px] text-muted-foreground tabular-nums">{node.count}</span>
        )}
      </div>
      {hasChildren && open && (
        <div className="mt-0.5">
          {node.children!.map((child, i) => (
            <TreeBranch key={i} node={child} offerings={offerings} items={items} onSelect={onSelect} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

export function AcademicPage() {
  const toast = useToast()
  const [tab, setTab] = useState('tree')
  const [source, setSource] = useState('')
  const [loading, setLoading] = useState(false)
  const [directory, setDirectory] = useState<TreeNode[]>([])
  const [offerings, setOfferings] = useState<Offering[]>([])
  const [treeItems, setTreeItems] = useState<AcademicItem[]>([])
  const [detail, setDetail] = useState<{ title: string; data: unknown } | null>(null)

  // Search state
  const [searchOffering, setSearchOffering] = useState('')
  const [searchKind, setSearchKind] = useState('')
  const [searchStatus, setSearchStatus] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<AcademicItem[]>([])
  const [sheetItem, setSheetItem] = useState<AcademicItem | null>(null)

  // Policy state
  const [policyVersion, setPolicyVersion] = useState(0)
  const [blockedRefs, setBlockedRefs] = useState<Set<string>>(new Set())
  const [savedRefs, setSavedRefs] = useState<Set<string>>(new Set())
  const [policyFilter, setPolicyFilter] = useState('')

  const loadTree = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams()
      if (source) q.set('source', source)
      const [tree, pol] = await Promise.all([
        api<{ directory?: TreeNode[]; offerings?: Offering[]; items?: AcademicItem[] }>(
          `/academic/tree${q.toString() ? `?${q}` : ''}`,
        ),
        api<PolicyResp>('/academic/collection-policy').catch(() => ({ version: 0, excluded: [] })),
      ])
      setDirectory(tree.directory || [])
      setOfferings(tree.offerings || [])
      setTreeItems(tree.items || [])
      setPolicyVersion(pol.version || 0)
      const refs = new Set((pol.excluded || []).map((e) => e.course_ref || '').filter(Boolean))
      setBlockedRefs(new Set(refs))
      setSavedRefs(new Set(refs))
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setLoading(false)
    }
  }, [source, toast])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault()
    try {
      const q = new URLSearchParams({ limit: '50' })
      if (source) q.set('source', source)
      if (searchOffering) q.set('offering_id', searchOffering)
      if (searchKind) q.set('kind', searchKind)
      if (searchStatus) q.set('status', searchStatus)
      if (searchQuery.trim()) q.set('search', searchQuery.trim())
      const res = await api<{ items?: AcademicItem[] }>(`/academic/items?${q}`)
      setSearchResults(res.items || [])
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const savePolicy = async () => {
    try {
      const res = await api<PolicyResp>('/academic/collection-policy', {
        method: 'PUT',
        body: { expected_version: policyVersion, excluded_course_refs: Array.from(blockedRefs) },
      })
      setPolicyVersion(res.version)
      setSavedRefs(new Set(blockedRefs))
      toast(`黑名单已保存（v${res.version}）`, 'success')
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const policyDirty =
    blockedRefs.size !== savedRefs.size || Array.from(blockedRefs).some((r) => !savedRefs.has(r))

  const filteredOfferings = offerings.filter((o) => {
    if (!policyFilter.trim()) return true
    const needle = policyFilter.trim().toLowerCase()
    return `${o.name || ''} ${o.teacher || ''} ${o.source} ${o.course_ref || ''}`.toLowerCase().includes(needle)
  })

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">学业归档与策略</h1>
          <p className="text-sm text-muted-foreground">
            已入库 {offerings.length} 个开课实例 · {treeItems.length} 条结构化事项（学习通 / MOOC）。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="全部来源" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">全部来源</SelectItem>
              <SelectItem value="chaoxing">学习通</SelectItem>
              <SelectItem value="mooc">中国大学 MOOC</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" asChild>
            <a href={`/api/v1/academic/tree?format=text${source ? `&source=${source}` : ''}`} target="_blank" rel="noreferrer">
              导出纯文本树 <ExternalLink className="size-3.5" />
            </a>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void loadTree()} disabled={loading}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
            刷新
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="tree">课程目录树</TabsTrigger>
          <TabsTrigger value="search">结构化搜索</TabsTrigger>
          <TabsTrigger value="policy">
            采集黑名单 {blockedRefs.size > 0 ? `(${blockedRefs.size})` : ''}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="tree">
          <div className="grid gap-4 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-5">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <BookOpen className="size-4 text-muted-foreground" />
                  课程 / 章节目录
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[68vh] overflow-y-auto space-y-1">
                {directory.map((node, idx) => (
                  <TreeBranch
                    key={idx}
                    node={node}
                    offerings={offerings}
                    items={treeItems}
                    onSelect={(title, data) => setDetail({ title, data })}
                  />
                ))}
                {directory.length === 0 && (
                  <p className="text-sm text-muted-foreground py-8 text-center">暂无归档目录</p>
                )}
              </CardContent>
            </Card>
            <Card className="lg:col-span-7 sticky top-20">
              <CardHeader className="pb-3">
                <CardTitle>{detail ? detail.title : '记录详情'}</CardTitle>
                <CardDescription>
                  {detail ? '结构化字段与原始证据快照' : '点击左侧目录中的课程或事项查看正文与时间依据'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {detail ? (
                  <pre className="max-h-[62vh] overflow-auto rounded-lg border bg-muted/40 p-4 text-xs font-mono whitespace-pre-wrap break-all">
                    {JSON.stringify(detail.data, null, 2)}
                  </pre>
                ) : (
                  <div className="rounded-lg border border-dashed py-16 text-center text-sm text-muted-foreground">
                    尚未选择条目
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="search" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>结构化筛选</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={runSearch} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
                <div className="space-y-1.5">
                  <Label>课程</Label>
                  <Select value={searchOffering} onValueChange={setSearchOffering}>
                    <SelectTrigger>
                      <SelectValue placeholder="全部课程" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">全部课程</SelectItem>
                      {offerings.map((o) => (
                        <SelectItem key={o.offering_id} value={o.offering_id}>
                          {o.name} ({o.source})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>类型</Label>
                  <Select value={searchKind} onValueChange={setSearchKind}>
                    <SelectTrigger>
                      <SelectValue placeholder="全部类型" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">全部类型</SelectItem>
                      {Object.entries(KIND_LABELS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>状态</Label>
                  <Select value={searchStatus} onValueChange={setSearchStatus}>
                    <SelectTrigger>
                      <SelectValue placeholder="全部状态" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">全部状态</SelectItem>
                      <SelectItem value="open">未完成</SelectItem>
                      <SelectItem value="submitted">已提交</SelectItem>
                      <SelectItem value="completed">已完成</SelectItem>
                      <SelectItem value="needs_redo">需重做</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>关键词</Label>
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="标题或正文关键词"
                  />
                </div>
                <Button type="submit">
                  <Search className="size-4" />
                  搜索
                </Button>
              </form>
            </CardContent>
          </Card>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>课程</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>标题</TableHead>
                <TableHead>截止时间</TableHead>
                <TableHead>状态</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {searchResults.map((it, i) => (
                <TableRow key={it.id || i} className="cursor-pointer" onClick={() => setSheetItem(it)}>
                  <TableCell className="font-medium max-w-[180px] truncate">{it.course_name || '—'}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{KIND_LABELS[it.kind || ''] || it.kind || '—'}</Badge>
                  </TableCell>
                  <TableCell className="max-w-[300px] truncate">{it.title || '（无标题）'}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatTime(it.deadline_at || it.deadline?.value || it.deadline?.date)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{it.status || 'unknown'}</Badge>
                  </TableCell>
                </TableRow>
              ))}
              {searchResults.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                    输入筛选条件后点击「搜索」查看结果
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="policy">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldBan className="size-4 text-muted-foreground" />
                    课程采集黑名单
                  </CardTitle>
                  <CardDescription>
                    开启开关的课程将停止定向采集（保留已有归档），当前策略版本 v{policyVersion}。
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {policyDirty && <Badge variant="warning">有未保存更改</Badge>}
                  <Button size="sm" disabled={!policyDirty} onClick={() => void savePolicy()}>
                    <Save className="size-4" />
                    保存策略
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                value={policyFilter}
                onChange={(e) => setPolicyFilter(e.target.value)}
                placeholder="筛选课程名、教师或平台..."
                className="max-w-sm"
              />
              <div className="divide-y rounded-lg border">
                {filteredOfferings.map((o) => {
                  const ref = o.course_ref || ''
                  const blocked = !!ref && blockedRefs.has(ref)
                  return (
                    <div
                      key={o.offering_id}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm truncate">{o.name || '未命名课程'}</span>
                          <Badge variant="outline">{o.source}</Badge>
                          {blocked && <Badge variant="destructive">已停采</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 truncate">
                          {o.teacher || '未知教师'} · <span className="font-mono">{ref || '无 course_ref'}</span>
                        </div>
                      </div>
                      <Switch
                        checked={blocked}
                        disabled={!ref}
                        onCheckedChange={(checked) => {
                          setBlockedRefs((prev) => {
                            const next = new Set(prev)
                            if (checked) next.add(ref)
                            else next.delete(ref)
                            return next
                          })
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!sheetItem} onOpenChange={(o) => !o && setSheetItem(null)}>
        <SheetContent>
          <DialogHeader>
            <DialogTitle>{sheetItem?.title || '事项详情'}</DialogTitle>
            <DialogDescription>
              {sheetItem?.course_name} · {KIND_LABELS[sheetItem?.kind || ''] || sheetItem?.kind}
            </DialogDescription>
          </DialogHeader>
          {sheetItem?.text && (
            <div className="rounded-lg border bg-muted/30 p-4 text-sm whitespace-pre-wrap">{sheetItem.text}</div>
          )}
          <pre className="rounded-lg border bg-muted/50 p-4 text-xs font-mono whitespace-pre-wrap break-all overflow-auto flex-1">
            {sheetItem ? JSON.stringify(sheetItem, null, 2) : ''}
          </pre>
        </SheetContent>
      </Dialog>
    </div>
  )
}
