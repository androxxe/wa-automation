import { useState, useRef, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import Pagination from '@/components/Pagination'
import TableScroll from '@/components/TableScroll'
import ReplyConversationModal from '@/components/ReplyConversationModal'
import ReanalyzeDialog from '@/components/ReanalyzeDialog'
import { Input } from '@/components/ui/input'
import { SelectField } from '@/components/ui/select'
import { useToast } from '@/lib/toast'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import type { AppConfigData, ReplyCategory, ConversationEntry } from '@aice/shared'

// ─── Types ────────────────────────────────────────────────────────────────────

interface MessageMetadata {
  pollDiagnostics?: Array<{ detectedAt: string; reason: string; phone: string }>
  staleDetectionCount?: number
  reanalyzedBy?: string
  reanalyzedAt?: string
  [key: string]: unknown
}

interface Reply {
  id:              string
  body:            string
  claudeCategory:  ReplyCategory | null
  claudeSentiment: string | null
  claudeSummary:   string | null
  jawaban:         number | null   // 1 = ya, 0 = tidak, null = unclear
  screenshotPath:  string | null
  receivedAt:      string
  conversation:    ConversationEntry[] | null
  message: {
    id:         string
    phone:      string
    sentAt:     string | null
    body:       string
    campaignId: string
    metadata:   MessageMetadata | null
    agent:      { name: string } | null
    campaign:   { id: string; name: string; bulan: string; campaignType: string }
    contact: {
      storeName:  string
      department: { name: string }
      area:       { name: string }
    }
  }
}

interface RepliesResponse {
  replies: Reply[]
  total:   number
  page:    number
  limit:   number
  pages:   number
  stats: {
    total:     number
    confirmed: number
    denied:    number
    question:  number
    unclear:   number
    invalid:   number
    other:     number
  }
}

interface Campaign {
  id:           string
  name:         string
  bulan:        string
  campaignType: string
}

interface ManualPollResult {
  queued:  Array<{ phone: string; agentId: number; mode?: 'unreplied' | 'fallback_latest' }>
  skipped: Array<{ phone: string; reason: string }>
}

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, string> = {
  confirmed: 'bg-green-100 text-green-700',
  denied:    'bg-red-100 text-red-600',
  question:  'bg-yellow-100 text-yellow-700',
  unclear:   'bg-gray-100 text-gray-600',
  invalid:   'bg-orange-100 text-orange-700',
  other:     'bg-blue-100 text-blue-700',
}

const SENTIMENT_COLORS: Record<string, string> = {
  positive: 'bg-green-400',
  neutral:  'bg-gray-400',
  negative: 'bg-red-400',
}

const CATEGORIES: { value: string; label: string }[] = [
  { value: '',          label: 'All Categories' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'denied',    label: 'Denied' },
  { value: 'question',  label: 'Question' },
  { value: 'unclear',   label: 'Unclear' },
  { value: 'invalid',   label: 'Invalid' },
  { value: 'other',     label: 'Other' },
]

const JAWABAN_OPTIONS: { value: string; label: string }[] = [
  { value: '',     label: 'All Jawaban' },
  { value: '1',    label: 'Ya' },
  { value: '0',    label: 'Tidak' },
  { value: 'null', label: 'Tidak Jelas' },
]

function MetadataCell({ metadata }: { metadata: MessageMetadata | null }) {
  if (!metadata) return <span className="text-muted-foreground/40 text-xs">—</span>
  return (
    <pre className="text-[10px] font-mono whitespace-pre-wrap break-all w-56 sm:w-72 lg:w-96 max-h-48 overflow-auto bg-muted/30 rounded p-2">
      {JSON.stringify(metadata, null, 2)}
    </pre>
  )
}

// ─── Screenshot Modal ─────────────────────────────────────────────────────────

function ScreenshotModal({ path, onClose }: { path: string; onClose: () => void }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
      <button
        type="button"
        aria-label="Close screenshot"
        className="absolute inset-0 w-full h-full cursor-default"
        onClick={onClose}
      />
      <div className="relative max-w-2xl w-full mx-4 z-10">
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-8 right-0 text-white text-sm opacity-80 hover:opacity-100"
        >
          Close ✕
        </button>
        <img
          src={`/api/replies/screenshot?p=${encodeURIComponent(path)}`}
          alt="reply screenshot"
          className="w-full rounded-lg shadow-2xl"
        />
      </div>
    </div>
  )
}

// ─── Campaign Combobox ────────────────────────────────────────────────────────

function CampaignPicker({
  value,
  onChange,
  campaigns,
  placeholder = '— Pilih campaign —',
  className = '',
}: {
  value:      string
  onChange:   (id: string) => void
  campaigns:  Campaign[]
  placeholder?: string
  className?: string
}) {
  const [search, setSearch] = useState('')
  const [open,   setOpen]   = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const selected = campaigns.find((c) => c.id === value)
  const filtered = campaigns.filter((c) => {
    const q = search.toLowerCase()
    return (
      c.name.toLowerCase().includes(q) ||
      c.bulan.toLowerCase().includes(q) ||
      c.campaignType.toLowerCase().includes(q)
    )
  })

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [])

  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full text-sm rounded-md border bg-background px-2 py-1.5 text-left flex items-center justify-between gap-2"
      >
        <span className={selected ? 'truncate' : 'text-muted-foreground truncate'}>
          {selected
            ? `${selected.name} — ${selected.bulan} — ${selected.campaignType}`
            : placeholder}
        </span>
        <span className="text-xs opacity-60 shrink-0">▾</span>
      </button>
      {open && (
        <div className="absolute z-30 left-0 top-full mt-1 w-full min-w-0 sm:min-w-[280px] max-w-[calc(100vw-2rem)] rounded-lg border bg-popover shadow-md">
          <div className="p-2 border-b">
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari campaign…"
              ref={(el) => { if (el) el.focus() }}
              className="h-8"
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {value && (
              <button
                type="button"
                className="w-full text-left text-sm px-3 py-2 hover:bg-accent text-muted-foreground"
                onClick={() => { onChange(''); setOpen(false); setSearch('') }}
              >
                — Hapus pilihan —
              </button>
            )}
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground px-3 py-4 text-center">
                Tidak ditemukan
              </p>
            )}
            {filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`w-full text-left text-sm px-3 py-2 hover:bg-accent ${c.id === value ? 'bg-accent/60 font-medium' : ''}`}
                onClick={() => { onChange(c.id); setOpen(false); setSearch('') }}
              >
                <span className="font-medium">{c.name}</span>
                <span className="text-muted-foreground text-xs ml-1">
                  — {c.bulan} — {c.campaignType}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Export Dropdown ──────────────────────────────────────────────────────────

function ExportDropdown({ campaignId, campaigns }: { campaignId: string; campaigns: Campaign[] }) {
  const { toast } = useToast()
  const [open, setOpen]           = useState(false)
  const [downloading, setDl]      = useState(false)
  const [selCampaign, setSelCamp] = useState(campaignId)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSelCamp(campaignId)
  }, [campaignId])

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  async function handleDownload() {
    if (!selCampaign) return
    setDl(true)
    setOpen(false)
    try {
      const res = await fetch(`/api/export/report-xlsx?campaignId=${selCampaign}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }))
        toast({ title: 'Download failed', description: (err as { error: string }).error, variant: 'destructive' })
        return
      }
      const blob = await res.blob()
      const url  = URL.createObjectURL(blob)
      const c    = campaigns.find((x) => x.id === selCampaign)
      const a    = document.createElement('a')
      a.href     = url
      a.download = `laporan_${c?.campaignType ?? ''}_${c?.bulan ?? ''}_${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      toast({ title: 'Download failed', description: String(err), variant: 'destructive' })
    } finally {
      setDl(false)
    }
  }

  return (
    <div className="relative w-full sm:w-auto" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={downloading}
        className="w-full sm:w-auto text-sm px-4 py-2 rounded-md border flex items-center justify-center gap-1.5 disabled:opacity-50"
      >
        {downloading ? 'Generating…' : 'Export'}
        <span className="text-xs opacity-60">▾</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover shadow-md z-20 p-1">
          {/* Export all responses */}
          <button
            type="button"
            className="w-full text-left text-sm px-3 py-2 rounded hover:bg-accent"
            onClick={() => { window.open('/api/export/responses', '_blank'); setOpen(false) }}
          >
            Export all responses (XLSX)
          </button>
          <button
            type="button"
            className="w-full text-left text-sm px-3 py-2 rounded hover:bg-accent"
            onClick={() => {
              apiFetch<{ path: string }>('/api/export/write', { method: 'POST' })
                .then(({ path }) => {
                  const a = document.createElement('a')
                  a.href = `/api/export/output-files/download?path=${encodeURIComponent(path)}`
                  document.body.appendChild(a)
                  a.click()
                  document.body.removeChild(a)
                })
                .catch((err) => toast({ title: 'Generate failed', description: err instanceof Error ? err.message : String(err), variant: 'destructive' }))
              setOpen(false)
            }}
          >
            Generate &amp; download responses XLSX
          </button>
          <div className="border-t my-1" />
          {/* Per-campaign report */}
          <p className="text-xs text-muted-foreground px-3 py-1">Download report (with screenshots)</p>
          <div className="px-3 pb-2 flex flex-col gap-2">
            <CampaignPicker
              value={selCampaign}
              onChange={setSelCamp}
              campaigns={campaigns}
            />
            <button
              type="button"
              onClick={handleDownload}
              disabled={!selCampaign || downloading}
              className="w-full text-sm px-3 py-1.5 rounded-md bg-primary text-primary-foreground disabled:opacity-50"
            >
              {downloading ? 'Generating…' : 'Download XLSX'}
            </button>
            <a
              href="/export"
              className="w-full text-sm px-3 py-1.5 rounded-md border text-center hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
            >
              Advanced Export →
            </a>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Stats Bar ────────────────────────────────────────────────────────────────

function StatsBar({ stats }: { stats: RepliesResponse['stats'] }) {
  const items = [
    { label: 'Total',     value: stats.total,     color: 'text-foreground' },
    { label: 'Confirmed', value: stats.confirmed, color: 'text-green-600'  },
    { label: 'Denied',    value: stats.denied,    color: 'text-red-600'    },
    { label: 'Question',  value: stats.question,  color: 'text-yellow-600' },
    { label: 'Unclear',   value: stats.unclear,   color: 'text-gray-500'   },
    { label: 'Invalid',   value: stats.invalid,   color: 'text-red-600'    },
    { label: 'Other',     value: stats.other,     color: 'text-blue-600'   },
  ]
  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 lg:grid-cols-7">
      {items.map(({ label, value, color }, i) => (
        <div
          key={label}
          className={`rounded-lg border bg-card px-4 py-3 text-center ${i === items.length - 1 ? 'col-span-2 md:col-span-1' : ''}`}
        >
          <p className={`text-2xl font-bold ${color}`}>{value}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
        </div>
      ))}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function Responses() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { user } = useAuth()
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false)
  const [filterCampaignId,   setFilterCampaignId]   = useState('')
  const [filterCampaignType, setFilterCampaignType] = useState('')
  const [filterBulan,        setFilterBulan]        = useState('')
  const [filterCategory,     setFilterCategory]     = useState('')
  const [filterJawaban,      setFilterJawaban]       = useState('')
  const [filterConversation, setFilterConversation]  = useState('')
  const [page,               setPage]                = useState(1)
  const [pageSize,           setPageSize]            = useState(50)
  const [screenshot,       setScreenshot]        = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { category: string; jawaban: string }>>({})
  const [pollingPhone, setPollingPhone] = useState<string | null>(null)
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null)

  // Reset to page 1 whenever filters change
  function updateFilter<T>(setter: (v: T) => void) {
    return (v: T) => { setter(v); setPage(1) }
  }

  const { data: campaigns = [] } = useQuery<Campaign[]>({
    queryKey: ['campaigns'],
    queryFn:  () => apiFetch<Campaign[]>('/api/campaigns'),
  })

  const repliesQuery = useQuery<RepliesResponse>({
    queryKey: ['replies', filterCampaignId, filterCampaignType, filterBulan, filterCategory, filterJawaban, filterConversation, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
      if (filterCampaignId)   params.set('campaignId',   filterCampaignId)
      if (filterCampaignType) params.set('campaignType', filterCampaignType)
      if (filterBulan)        params.set('bulan',        filterBulan)
      if (filterCategory)     params.set('category',     filterCategory)
      if (filterJawaban)      params.set('jawaban',      filterJawaban)
      if (filterConversation) params.set('hasConversation', filterConversation)
      return apiFetch<RepliesResponse>(`/api/replies?${params}`)
    },
    placeholderData: (prev) => prev,
  })

  const data    = repliesQuery.data
  const replies = data?.replies ?? []
  const stats   = data?.stats ?? { total: 0, confirmed: 0, denied: 0, question: 0, unclear: 0, invalid: 0, other: 0 }
  const pages   = data?.pages ?? 1

  // Replies can disappear (re-poll / refetch), leaving `page` past the end.
  useEffect(() => {
    if (data && data.pages > 0 && page > data.pages) setPage(data.pages)
  }, [data, page])

  // Live lookup so the modal reflects refetched data (conversation updates after send)
  const replyTarget = replyTargetId ? replies.find((r) => r.id === replyTargetId) ?? null : null

  const updateReplyMutation = useMutation({
    mutationFn: (payload: { id: string; category: string; jawaban: string }) =>
      apiFetch(`/api/replies/${payload.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          category: payload.category || null,
          jawaban: payload.jawaban === '1' ? 1 : payload.jawaban === '0' ? 0 : null,
        }),
      }),
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['replies'] })
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[variables.id]
        return next
      })
    },
    onError: (e) => toast({ title: 'Update failed', description: String(e), variant: 'destructive' }),
  })

  const pollMutation = useMutation({
    mutationFn: (phone: string) =>
      apiFetch<ManualPollResult>('/api/replies/poll-manual', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ phones: [phone] }),
      }),
    onSuccess: (result) => {
      const q = result.queued[0]
      toast(q
        ? {
            title: 'Poll queued',
            description: `${q.phone} (agent #${q.agentId})${q.mode === 'fallback_latest' ? ' — checking latest' : ''}`,
            variant: 'success',
          }
        : {
            title: 'Poll skipped',
            description: result.skipped[0]?.reason ?? 'no message found',
          })
      queryClient.invalidateQueries({ queryKey: ['replies'] })
    },
    onError: (e) => toast({ title: 'Poll failed', description: String(e), variant: 'destructive' }),
    onSettled: () => setPollingPhone(null),
  })

  const { data: config } = useQuery<AppConfigData>({
    queryKey: ['config'],
    queryFn:  () => apiFetch<AppConfigData>('/api/config'),
  })
  const modelName = config?.llmModelName ?? 'AI'

  const uniqueTypes = [...new Set(campaigns.map((c) => c.campaignType))].sort()
  const uniqueBulans = [...new Set(campaigns.map((c) => c.bulan))].sort()

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight">Responses</h2>
          <p className="text-muted-foreground">Incoming replies analyzed by {modelName}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          {user?.role === 'ADMIN' && (
            <Button variant="outline" onClick={() => setReanalyzeOpen(true)} className="w-full sm:w-auto">
              Reanalyze AI
            </Button>
          )}
          <ExportDropdown campaignId={filterCampaignId} campaigns={campaigns} />
        </div>
      </div>

      {/* Stats bar */}
      <StatsBar stats={stats} />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <CampaignPicker
          value={filterCampaignId}
          onChange={updateFilter(setFilterCampaignId)}
          campaigns={campaigns}
          placeholder="All Campaigns"
          className="w-full sm:w-64"
        />

        <SelectField
          value={filterCampaignType}
          onValueChange={updateFilter(setFilterCampaignType)}
          className="w-full sm:w-[140px]"
          options={[
            { value: '', label: 'All Types' },
            ...uniqueTypes.map((t) => ({ value: t, label: t })),
          ]}
        />

        <SelectField
          value={filterBulan}
          onValueChange={updateFilter(setFilterBulan)}
          className="w-full sm:w-[140px]"
          options={[
            { value: '', label: 'All Months' },
            ...uniqueBulans.map((b) => ({ value: b, label: b })),
          ]}
        />

        <SelectField
          value={filterCategory}
          onValueChange={updateFilter(setFilterCategory)}
          className="w-full sm:w-[160px]"
          options={CATEGORIES}
        />

        <SelectField
          value={filterJawaban}
          onValueChange={updateFilter(setFilterJawaban)}
          className="w-full sm:w-[150px]"
          options={JAWABAN_OPTIONS}
        />

        <SelectField
          value={filterConversation}
          onValueChange={updateFilter(setFilterConversation)}
          className="w-full sm:w-[170px]"
          options={[
            { value: '', label: 'All Conversations' },
            { value: '1', label: 'Has conversation' },
            { value: '0', label: 'No conversation' },
          ]}
        />

        {(filterCampaignId || filterCampaignType || filterBulan || filterCategory || filterJawaban || filterConversation) && (
          <button
            type="button"
            onClick={() => { setFilterCampaignId(''); setFilterCampaignType(''); setFilterBulan(''); setFilterCategory(''); setFilterJawaban(''); setFilterConversation(''); setPage(1) }}
            className="w-full py-1 text-center text-xs text-muted-foreground hover:text-foreground underline sm:w-auto sm:py-0 sm:text-left"
          >
            Clear filters
          </button>
        )}

        {repliesQuery.isFetching && (
          <span className="text-xs text-muted-foreground sm:ml-auto">Loading…</span>
        )}
      </div>

      {/* Table */}
      <TableScroll className="rounded-lg border">
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="bg-muted text-muted-foreground text-xs uppercase tracking-wider">
            <tr>
              {['Campaign', 'Store', 'Phone', 'Area / Dept', 'Message Sent', 'Reply', 'Summary', 'Jawaban', 'Category', 'Time', 'Screenshot', 'Update'].map((h) => (
                <th key={h} className="px-3 py-2.5 text-left font-medium whitespace-nowrap">{h}</th>
              ))}
              <th className="px-3 py-2.5 text-left font-medium whitespace-nowrap w-32">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {replies.length === 0 && !repliesQuery.isFetching && (
              <tr>
                <td colSpan={13} className="px-4 py-10 text-center text-muted-foreground">
                  No replies yet
                </td>
              </tr>
            )}
            {replies.map((r) => (
              <tr key={r.id} className="hover:bg-accent/50 align-top">
                {/* Campaign */}
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <p className="font-medium text-xs leading-tight">{r.message.campaign.name}</p>
                  <p className="text-muted-foreground text-xs">{r.message.campaign.bulan} · {r.message.campaign.campaignType}</p>
                  <p className="text-muted-foreground text-xs">
                    Agent: {r.message.agent?.name ?? '—'}
                  </p>
                </td>

                {/* Store */}
                <td className="px-3 py-2.5 font-medium whitespace-nowrap">
                  {r.message.contact.storeName}
                </td>

                {/* Phone */}
                <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap">
                  {r.message.phone}
                </td>

                {/* Area / Dept */}
                <td className="px-3 py-2.5 text-muted-foreground text-xs whitespace-nowrap">
                  <p>{r.message.contact.area.name}</p>
                  <p>{r.message.contact.department.name}</p>
                </td>

                {/* Message Sent */}
                <td className="px-3 py-2.5 max-w-[160px]">
                  <p className="truncate text-xs text-muted-foreground" title={r.message.body}>
                    {r.message.body.slice(0, 60)}{r.message.body.length > 60 ? '…' : ''}
                  </p>
                </td>

                {/* Reply */}
                <td className="px-3 py-2.5 max-w-[180px]">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate" title={r.body}>
                      {r.body.slice(0, 70)}{r.body.length > 70 ? '…' : ''}
                    </p>
                    {r.conversation && r.conversation.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setReplyTargetId(r.id)}
                        title="View conversation"
                        className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium shrink-0 hover:bg-blue-200"
                      >
                        → {r.conversation.length}
                      </button>
                    )}
                  </div>
                </td>

                {/* AI Summary */}
                <td className="px-3 py-2.5 max-w-[200px]">
                  {r.claudeSummary ? (
                    <p className="text-xs text-muted-foreground italic leading-snug" title={r.claudeSummary}>
                      {r.claudeSummary.slice(0, 80)}{r.claudeSummary.length > 80 ? '…' : ''}
                    </p>
                  ) : (
                    <span className="text-muted-foreground/40 text-xs">—</span>
                  )}
                </td>

                {/* Jawaban */}
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <SelectField
                    value={drafts[r.id]?.jawaban ?? (r.jawaban === null ? 'null' : String(r.jawaban))}
                    onValueChange={(nextJawaban) => {
                      const currentCategory = drafts[r.id]?.category ?? (r.claudeCategory ?? '')
                      setDrafts((prev) => ({
                        ...prev,
                        [r.id]: { category: currentCategory, jawaban: nextJawaban },
                      }))
                    }}
                    className="h-7 w-[100px] px-2 text-xs sm:w-[110px] sm:px-3"
                    options={[
                      { value: '1', label: 'Ya' },
                      { value: '0', label: 'Tidak' },
                      { value: 'null', label: 'Tidak Jelas' },
                    ]}
                  />
                </td>

                {/* Category */}
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <div className="space-y-1">
                    <SelectField
                      value={drafts[r.id]?.category ?? (r.claudeCategory ?? '')}
                      onValueChange={(nextCategory) => {
                        const currentJawaban = drafts[r.id]?.jawaban ?? (r.jawaban === null ? 'null' : String(r.jawaban))
                        setDrafts((prev) => ({
                          ...prev,
                          [r.id]: { category: nextCategory, jawaban: currentJawaban },
                        }))
                      }}
                      className="h-7 min-w-[104px] px-2 text-xs sm:min-w-[120px] sm:px-3"
                      options={[
                        { value: '', label: '—' },
                        { value: 'confirmed', label: 'Confirmed' },
                        { value: 'denied', label: 'Denied' },
                        { value: 'question', label: 'Question' },
                        { value: 'unclear', label: 'Unclear' },
                        { value: 'invalid', label: 'Invalid' },
                        { value: 'other', label: 'Other' },
                      ]}
                    />
                    {(drafts[r.id]?.category ?? r.claudeCategory) && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 w-fit ${CATEGORY_COLORS[(drafts[r.id]?.category ?? r.claudeCategory ?? '') as ReplyCategory] ?? ''}`}>
                        {r.claudeSentiment && (
                          <span
                            className={`inline-block w-1.5 h-1.5 rounded-full ${SENTIMENT_COLORS[r.claudeSentiment] ?? 'bg-gray-400'}`}
                            title={r.claudeSentiment}
                          />
                        )}
                        {drafts[r.id]?.category ?? r.claudeCategory}
                      </span>
                    )}
                  </div>
                </td>

                {/* Time */}
                <td className="px-3 py-2.5 text-muted-foreground text-xs whitespace-nowrap">
                  {new Date(r.receivedAt).toLocaleString('id-ID', {
                    day:    '2-digit',
                    month:  'short',
                    year:   'numeric',
                    hour:   '2-digit',
                    minute: '2-digit',
                  })}
                </td>

                {/* Screenshot */}
                <td className="px-3 py-2.5">
                  {r.screenshotPath ? (
                    <button
                      type="button"
                      onClick={() => setScreenshot(r.screenshotPath)}
                      aria-label="View screenshot"
                      className="text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                      </svg>
                    </button>
                  ) : (
                    <span aria-hidden="true" className="text-muted-foreground/20">
                      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>
                      </svg>
                    </span>
                  )}
                </td>

                {/* Update */}
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const category = drafts[r.id]?.category ?? (r.claudeCategory ?? '')
                        const jawaban = drafts[r.id]?.jawaban ?? (r.jawaban === null ? 'null' : String(r.jawaban))
                        updateReplyMutation.mutate({ id: r.id, category, jawaban })
                      }}
                      disabled={updateReplyMutation.isPending || (() => {
                        const category = drafts[r.id]?.category ?? (r.claudeCategory ?? '')
                        const jawaban = drafts[r.id]?.jawaban ?? (r.jawaban === null ? 'null' : String(r.jawaban))
                        return category === (r.claudeCategory ?? '') && jawaban === (r.jawaban === null ? 'null' : String(r.jawaban))
                      })()}
                      className="text-xs px-3 py-1.5 rounded-md border hover:bg-accent disabled:opacity-40"
                    >
                      {updateReplyMutation.isPending ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setPollingPhone(r.message.phone); pollMutation.mutate(r.message.phone) }}
                      disabled={pollingPhone !== null}
                      className="text-xs px-3 py-1.5 rounded-md border border-amber-300 text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                      title="Check WhatsApp for a newer reply for this phone"
                    >
                      {pollingPhone === r.message.phone ? 'Polling…' : 'Poll'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTargetId(r.id)}
                      className="text-xs px-3 py-1.5 rounded-md border bg-primary/5 hover:bg-primary/10"
                      title="Reply to this contact"
                    >
                      Reply
                    </button>
                  </div>
                </td>
                {/* Metadata */}
                <td className="px-3 py-2.5 align-top">
                  <MetadataCell metadata={r.message.metadata} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Rows per page
          <SelectField
            value={String(pageSize)}
            onValueChange={(v) => { setPageSize(Number(v)); setPage(1) }}
            className="h-8 w-[80px]"
            options={[25, 50, 100, 200].map((size) => ({ value: String(size), label: String(size) }))}
          />
        </div>
        <div className="min-w-0 max-w-full overflow-x-auto">
          <Pagination
            page={page}
            pages={pages}
            total={data?.total ?? 0}
            limit={pageSize}
            onPageChange={setPage}
            itemLabel="replies"
          />
        </div>
      </div>

      {/* Screenshot modal */}
      {screenshot && (
        <ScreenshotModal path={screenshot} onClose={() => setScreenshot(null)} />
      )}

      <ReanalyzeDialog
        open={reanalyzeOpen}
        onOpenChange={setReanalyzeOpen}
        onDone={() => queryClient.invalidateQueries({ queryKey: ['replies'] })}
      />

      {/* Conversation reply modal */}
      {replyTarget && (
        <ReplyConversationModal
          replyId={replyTarget.id}
          phone={replyTarget.message.phone}
          storeName={replyTarget.message.contact.storeName}
          incomingBody={replyTarget.body}
          conversation={replyTarget.conversation}
          onClose={() => setReplyTargetId(null)}
          onRefresh={() => queryClient.invalidateQueries({ queryKey: ['replies'] })}
        />
      )}
    </div>
  )
}
