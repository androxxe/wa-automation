import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils'
import type { AppConfigData } from '@aice/shared'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { SelectField } from '@/components/ui/select'
import { useConfirm } from '@/lib/confirm'

interface Agent {
  id:             number
  name:           string
  profilePath:    string
  status:         string
  phoneNumber:    string
  dailySendCap:   number | null
  breakEvery:     number | null
  breakMinMs:     number | null
  breakMaxMs:     number | null
  typeDelayMinMs: number | null
  typeDelayMaxMs: number | null
  departmentId:   string | null
  departmentName: string | null
  activeJobCount: number
  sentToday:      number
  screenshot:     string | null
  warmMode:       boolean
  isWarmed:       boolean
  warmedAt:       string | null
  validationOnly: boolean
  restrictedUntil:   string | null
  restrictionCount:  number
  lastRestrictedAt:  string | null
}

interface Department {
  id:   string
  name: string
}

const STATUS_COLORS: Record<string, string> = {
  ONLINE:     'bg-green-500',
  QR:         'bg-yellow-500 animate-pulse',
  STARTING:   'bg-blue-500 animate-pulse',
  ERROR:      'bg-red-500',
  RESTRICTED: 'bg-orange-500',
  OFFLINE:    'bg-gray-400',
}

export default function Agents() {
  const queryClient = useQueryClient()
  const confirm = useConfirm()
  const [showAdd, setShowAdd]   = useState(false)
  const [form, setForm]         = useState({ name: '', phoneNumber: '', departmentId: '', dailySendCap: '', breakEvery: '', breakMinMs: '', breakMaxMs: '', typeDelayMin: '', typeDelayMax: '' })
  const [editing, setEditing]   = useState<Agent | null>(null)
  const [editForm, setEditForm] = useState({ name: '', phoneNumber: '', departmentId: '', dailySendCap: '', breakEvery: '', breakMinMs: '', breakMaxMs: '', typeDelayMin: '', typeDelayMax: '', warmMode: false, validationOnly: false })
  const [qrAgent, setQrAgent]   = useState<Agent | null>(null)

  const { data: config } = useQuery<AppConfigData>({
    queryKey: ['config'],
    queryFn:  () => apiFetch<AppConfigData>('/api/config'),
  })

  // Pre-fill defaults from env when opening the Add form
  useEffect(() => {
    if (showAdd && config) {
      setForm((f) => ({
        ...f,
        dailySendCap: f.dailySendCap || String(config.defaultDailySendCap),
        breakEvery:   f.breakEvery   || String(config.defaultBreakEvery),
        breakMinMs:   f.breakMinMs   || String(config.defaultBreakMinSec),
        breakMaxMs:   f.breakMaxMs   || String(config.defaultBreakMaxSec),
        typeDelayMin: f.typeDelayMin || String(config.defaultTypeDelayMin),
        typeDelayMax: f.typeDelayMax || String(config.defaultTypeDelayMax),
      }))
    }
  }, [showAdd, config])

  // Poll every 5s — covers live screenshot + status updates
  const { data: agents = [], isLoading } = useQuery<Agent[]>({
    queryKey:       ['agents'],
    queryFn:        () => apiFetch<Agent[]>('/api/agents'),
    refetchInterval: 5000,
  })

  // Request fresh screenshots on demand while this page is visible — the worker
  // otherwise only captures on a slow cadence, so this keeps the preview live
  // without paying the capture cost when nobody is watching the page.
  const agentsRef = useRef<Agent[]>([])
  agentsRef.current = agents

  useEffect(() => {
    const requestScreenshots = () => {
      if (document.visibilityState !== 'visible') return
      for (const a of agentsRef.current) {
        if (a.status === 'OFFLINE') continue
        apiFetch(`/api/agents/${a.id}/screenshot/refresh`, { method: 'POST' }).catch(() => {})
      }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') requestScreenshots()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(requestScreenshots, 30000)
    requestScreenshots()
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(timer)
    }
  }, [])

  // Poll the cropped QR code every 5s while the scan modal is open
  const { data: qrData } = useQuery<{ qr: string | null }>({
    queryKey:       ['agent-qr', qrAgent?.id],
    queryFn: () => {
      if (!qrAgent) throw new Error('No QR agent selected')
      return apiFetch<{ qr: string | null }>(`/api/agents/${qrAgent.id}/qr`)
    },
    enabled:        qrAgent !== null,
    refetchInterval: 5000,
  })

  // Auto-close the QR modal once the agent connects
  useEffect(() => {
    if (qrAgent && agents.some((a) => a.id === qrAgent.id && a.status === 'ONLINE')) {
      setQrAgent(null)
    }
  }, [agents, qrAgent])

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn:  () => apiFetch<Department[]>('/api/files/areas'),
  })

  const startMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/agents/${id}/start`, { method: 'POST' }),
    onSuccess:  () => setTimeout(() => queryClient.invalidateQueries({ queryKey: ['agents'] }), 1000),
  })

  const stopMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/agents/${id}/stop`, { method: 'POST' }),
    onSuccess:  () => setTimeout(() => queryClient.invalidateQueries({ queryKey: ['agents'] }), 1000),
  })

  const refreshScreenshotMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/agents/${id}/screenshot/refresh`, { method: 'POST' }),
    onSuccess:  () => setTimeout(() => queryClient.invalidateQueries({ queryKey: ['agents'] }), 1200),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/agents/${id}`, { method: 'DELETE' }),
    onSuccess:  () => queryClient.invalidateQueries({ queryKey: ['agents'] }),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: { name?: string; phoneNumber?: string; departmentId?: string | null; dailySendCap?: number | null; breakEvery?: number | null; breakMinMs?: number | null; breakMaxMs?: number | null; typeDelayMinMs?: number | null; typeDelayMaxMs?: number | null; warmMode?: boolean; validationOnly?: boolean } }) =>
      apiFetch(`/api/agents/${id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agents'] })
      setEditing(null)
    },
  })

  const retryMutation = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/agents/${id}/retry`, { method: 'POST' }),
    onSuccess:  () => queryClient.invalidateQueries({ queryKey: ['agents'] }),
  })

  const clearRestrictionMutation = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/agents/${id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ clearRestriction: true }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['agents'] }),
  })

  const createMutation = useMutation({
    mutationFn: (data: { name: string; phoneNumber: string; departmentId?: string; dailySendCap?: number; breakEvery?: number; breakMinMs?: number; breakMaxMs?: number; typeDelayMinMs?: number; typeDelayMaxMs?: number }) =>
      apiFetch('/api/agents', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['agents'] })
      setShowAdd(false)
      // Reset to empty — useEffect will re-fill break defaults on next open
      setForm({ name: '', phoneNumber: '', departmentId: '', dailySendCap: '', breakEvery: '', breakMinMs: '', breakMaxMs: '', typeDelayMin: '', typeDelayMax: '' })
    },
  })

  function handleEdit(agent: Agent) {
    setEditing(agent)
    setEditForm({
      name:           agent.name,
      phoneNumber:    agent.phoneNumber,
      departmentId:   agent.departmentId ?? '',
      dailySendCap:   String(agent.dailySendCap   ?? config?.defaultDailySendCap ?? 150),
      breakEvery:     String(agent.breakEvery      ?? config?.defaultBreakEvery   ?? 30),
      breakMinMs:     String(Math.round((agent.breakMinMs ?? (config ? config.defaultBreakMinSec * 1000 : 180000)) / 1000)),
      breakMaxMs:     String(Math.round((agent.breakMaxMs ?? (config ? config.defaultBreakMaxSec * 1000 : 480000)) / 1000)),
      typeDelayMin:   String(agent.typeDelayMinMs  ?? config?.defaultTypeDelayMin ?? 80),
      typeDelayMax:   String(agent.typeDelayMaxMs  ?? config?.defaultTypeDelayMax ?? 180),
      warmMode:       agent.warmMode,
      validationOnly: agent.validationOnly,
    })
  }

  function handleSaveEdit() {
    if (!editing || !editForm.name || !editForm.phoneNumber) return
    updateMutation.mutate({
      id: editing.id,
      data: {
        name:           editForm.name,
        phoneNumber:    editForm.phoneNumber,
        departmentId:   editForm.departmentId || null,
        dailySendCap:   editForm.dailySendCap  ? parseInt(editForm.dailySendCap, 10)          : null,
        breakEvery:     editForm.breakEvery    ? parseInt(editForm.breakEvery, 10)             : null,
        breakMinMs:     editForm.breakMinMs    ? parseInt(editForm.breakMinMs, 10) * 1000      : null,
        breakMaxMs:     editForm.breakMaxMs    ? parseInt(editForm.breakMaxMs, 10) * 1000      : null,
        typeDelayMinMs: editForm.typeDelayMin  ? parseInt(editForm.typeDelayMin, 10)            : null,
        typeDelayMaxMs: editForm.typeDelayMax  ? parseInt(editForm.typeDelayMax, 10)            : null,
        warmMode:       editForm.warmMode,
        validationOnly: editForm.validationOnly,
      },
    })
  }

  function handleAdd() {
    if (!form.name || !form.phoneNumber) return
    createMutation.mutate({
      name:        form.name,
      phoneNumber: form.phoneNumber,
      ...(form.departmentId && { departmentId:   form.departmentId }),
      ...(form.dailySendCap && { dailySendCap:   parseInt(form.dailySendCap, 10) }),
      ...(form.breakEvery   && { breakEvery:     parseInt(form.breakEvery, 10) }),
      ...(form.breakMinMs   && { breakMinMs:     parseInt(form.breakMinMs, 10) * 1000 }),
      ...(form.breakMaxMs   && { breakMaxMs:     parseInt(form.breakMaxMs, 10) * 1000 }),
      ...(form.typeDelayMin && { typeDelayMinMs: parseInt(form.typeDelayMin, 10) }),
      ...(form.typeDelayMax && { typeDelayMaxMs: parseInt(form.typeDelayMax, 10) }),
    })
  }

  // ─── Edit modal ─────────────────────────────────────────────────────────────
  const EditModal = editing && (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => setEditing(null)} />
      <div className="relative flex max-h-[90dvh] w-full max-w-lg min-w-0 flex-col mx-4 rounded-lg border bg-background shadow-lg">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
        <h3 className="font-semibold break-words">Edit Agent — {editing.name}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name" className="text-sm font-medium">Name</Label>
            <Input id="edit-name" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-phone" className="text-sm font-medium">Phone number</Label>
            <Input id="edit-phone" value={editForm.phoneNumber} onChange={(e) => setEditForm((f) => ({ ...f, phoneNumber: e.target.value }))} placeholder="+628xxxxxxxxx" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="edit-dept" className="text-sm font-medium">Department</Label>
            <SelectField
              id="edit-dept"
              value={editForm.departmentId}
              onValueChange={(v) => setEditForm((f) => ({ ...f, departmentId: v }))}
              options={[
                { value: '', label: '— Shared pool —' },
                ...departments.map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="edit-daily-cap" className="text-xs font-medium text-muted-foreground">Daily send cap (messages/day)</Label>
          <Input id="edit-daily-cap" type="number" min={1} value={editForm.dailySendCap} onChange={(e) => setEditForm((f) => ({ ...f, dailySendCap: e.target.value }))} />
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Break settings</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="edit-break-every" className="text-xs text-muted-foreground">Break every (msgs)</Label>
              <Input id="edit-break-every" type="number" min={1} value={editForm.breakEvery} onChange={(e) => setEditForm((f) => ({ ...f, breakEvery: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-break-min" className="text-xs text-muted-foreground">Min break (sec)</Label>
              <Input id="edit-break-min" type="number" min={1} value={editForm.breakMinMs} onChange={(e) => setEditForm((f) => ({ ...f, breakMinMs: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-break-max" className="text-xs text-muted-foreground">Max break (sec)</Label>
              <Input id="edit-break-max" type="number" min={1} value={editForm.breakMaxMs} onChange={(e) => setEditForm((f) => ({ ...f, breakMaxMs: e.target.value }))} />
            </div>
          </div>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Typing speed (ms per keystroke)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="edit-type-min" className="text-xs text-muted-foreground">Min delay (ms)</Label>
              <Input id="edit-type-min" type="number" min={1} value={editForm.typeDelayMin} onChange={(e) => setEditForm((f) => ({ ...f, typeDelayMin: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-type-max" className="text-xs text-muted-foreground">Max delay (ms)</Label>
              <Input id="edit-type-max" type="number" min={1} value={editForm.typeDelayMax} onChange={(e) => setEditForm((f) => ({ ...f, typeDelayMax: e.target.value }))} />
            </div>
          </div>
        </div>
        <div className="space-y-1 pt-1">
          <Label htmlFor="edit-warm-mode" className="flex items-start gap-3 cursor-pointer">
            <Checkbox
              id="edit-warm-mode"
              checked={editForm.warmMode}
              disabled={editForm.validationOnly}
              onCheckedChange={(v) => setEditForm((f) => ({ ...f, warmMode: v === true }))}
              className="mt-0.5 disabled:opacity-40"
            />
            <div className="min-w-0">
              <p className={`text-sm font-medium ${editForm.validationOnly ? 'text-muted-foreground' : ''}`}>Warm Mode</p>
              <p className="text-xs text-muted-foreground">
                {editForm.validationOnly
                  ? 'Disabled — incompatible with Validation Only mode'
                  : 'Enable warm mode — agent will be excluded from campaigns and available for warming sessions'}
              </p>
            </div>
          </Label>
        </div>
        <div className="space-y-1 pt-1">
          <Label htmlFor="edit-validation-only" className="flex items-start gap-3 cursor-pointer">
            <Checkbox
              id="edit-validation-only"
              checked={editForm.validationOnly}
              disabled={editForm.warmMode}
              onCheckedChange={(v) => setEditForm((f) => ({ ...f, validationOnly: v === true }))}
              className="mt-0.5 disabled:opacity-40"
            />
            <div className="min-w-0">
              <p className={`text-sm font-medium ${editForm.warmMode ? 'text-muted-foreground' : ''}`}>Hanya untuk Validasi</p>
              <p className="text-xs text-muted-foreground">
                {editForm.warmMode
                  ? 'Disabled — incompatible with Warm Mode'
                  : 'Agent hanya digunakan untuk phone-check (Validasi WA), tidak pernah dipakai untuk kirim kampanye'}
              </p>
            </div>
          </Label>
        </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 sm:px-6">
          <button type="button" onClick={() => setEditing(null)} className="border text-sm px-4 py-2 rounded-md">Cancel</button>
          <button
            type="button"
            onClick={handleSaveEdit}
            disabled={updateMutation.isPending || !editForm.name || !editForm.phoneNumber}
            className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50"
          >
            {updateMutation.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )

  // ─── QR scan modal ──────────────────────────────────────────────────────────
  const QrModal = qrAgent && (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={() => setQrAgent(null)} />
      <div className="relative bg-background rounded-lg shadow-lg border w-full max-w-md min-w-0 mx-4 max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-4">
        <h3 className="font-semibold break-words">Scan QR — {qrAgent.name}</h3>
        <div className="mx-auto w-full max-w-[18rem] aspect-square rounded-md border bg-white flex items-center justify-center overflow-hidden">
          {qrData?.qr ? (
            <img src={`data:image/png;base64,${qrData.qr}`} alt="WhatsApp QR code" className="w-full h-full object-contain" />
          ) : (
            <span className="text-sm text-muted-foreground animate-pulse">Waiting for QR…</span>
          )}
        </div>
        <ol className="text-sm text-muted-foreground space-y-1 list-decimal list-inside">
          <li>Open WhatsApp on your phone</li>
          <li>Settings → Linked Devices → Link a Device</li>
          <li>Scan the QR above</li>
        </ol>
        <div className="flex flex-wrap justify-end">
          <button type="button" onClick={() => setQrAgent(null)} className="border text-sm px-4 py-2 rounded-md">
            Close
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="space-y-6">
      {EditModal}
      {QrModal}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold tracking-tight">Agents</h2>
          <p className="text-muted-foreground">Manage WhatsApp browser agents</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md shrink-0"
        >
          Add Agent
        </button>
      </div>

      {showAdd && (
        <div className="rounded-lg border bg-card p-4 sm:p-5 space-y-4">
          <h3 className="font-semibold">New Agent</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="agent-name" className="text-sm font-medium">Name</Label>
              <Input
                id="agent-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Agent 1"
               
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="agent-phone" className="text-sm font-medium">Phone number <span className="text-destructive">*</span></Label>
              <Input
                id="agent-phone"
                value={form.phoneNumber}
                onChange={(e) => setForm((f) => ({ ...f, phoneNumber: e.target.value }))}
                placeholder="+628xxxxxxxxx"
               
              />
              <p className="text-xs text-muted-foreground">WhatsApp number of this agent's account</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="agent-dept" className="text-sm font-medium">Department (optional)</Label>
              <SelectField
                id="agent-dept"
                value={form.departmentId}
                onValueChange={(v) => setForm((f) => ({ ...f, departmentId: v }))}
                options={[
                  { value: '', label: '— Shared pool —' },
                  ...departments.map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
            </div>
          </div>
          {/* Daily send cap */}
          <div className="space-y-1">
            <Label htmlFor="add-daily-cap" className="text-xs font-medium text-muted-foreground">Daily send cap (messages/day)</Label>
            <Input id="add-daily-cap" type="number" min={1} value={form.dailySendCap} onChange={(e) => setForm((f) => ({ ...f, dailySendCap: e.target.value }))} />
          </div>
          {/* Break settings */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Break settings</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="add-break-every" className="text-xs text-muted-foreground">Break every (messages)</Label>
                <Input id="add-break-every" type="number" min={1} value={form.breakEvery} onChange={(e) => setForm((f) => ({ ...f, breakEvery: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="add-break-min" className="text-xs text-muted-foreground">Min break (seconds)</Label>
                <Input id="add-break-min" type="number" min={1} value={form.breakMinMs} onChange={(e) => setForm((f) => ({ ...f, breakMinMs: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="add-break-max" className="text-xs text-muted-foreground">Max break (seconds)</Label>
                <Input id="add-break-max" type="number" min={1} value={form.breakMaxMs} onChange={(e) => setForm((f) => ({ ...f, breakMaxMs: e.target.value }))} />
              </div>
            </div>
          </div>
          {/* Typing speed */}
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Typing speed (ms per keystroke)</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="add-type-min" className="text-xs text-muted-foreground">Min delay (ms)</Label>
                <Input id="add-type-min" type="number" min={1} value={form.typeDelayMin} onChange={(e) => setForm((f) => ({ ...f, typeDelayMin: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="add-type-max" className="text-xs text-muted-foreground">Max delay (ms)</Label>
                <Input id="add-type-max" type="number" min={1} value={form.typeDelayMax} onChange={(e) => setForm((f) => ({ ...f, typeDelayMax: e.target.value }))} />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleAdd}
              disabled={createMutation.isPending || !form.name || !form.phoneNumber}
              className="bg-primary text-primary-foreground text-sm px-4 py-2 rounded-md disabled:opacity-50"
            >
              {createMutation.isPending ? 'Creating…' : 'Create Agent'}
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="border text-sm px-4 py-2 rounded-md">
              Cancel
            </button>
          </div>
        </div>
      )}

      {isLoading && <div className="text-center py-12 text-muted-foreground">Loading agents…</div>}
      {!isLoading && agents.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">No agents configured yet.</div>
      )}

      <div className="grid gap-4">
        {agents.map((agent) => (
          <div key={agent.id} className="rounded-lg border bg-card p-4 sm:p-5">
            <div className="flex flex-col lg:flex-row lg:items-start gap-4">
              <div className={`shrink-0 w-full ${agent.screenshot ? 'aspect-video' : 'h-24'} sm:aspect-auto sm:w-40 sm:h-28 rounded-md overflow-hidden border bg-muted flex items-center justify-center`}>
                {agent.screenshot ? (
                  ['QR', 'STARTING'].includes(agent.status) ? (
                    <button
                      type="button"
                      onClick={() => setQrAgent(agent)}
                      className="w-full h-full cursor-pointer hover:opacity-80"
                      title={`Open ${agent.name} QR`}
                    >
                      <img
                        src={`data:image/jpeg;base64,${agent.screenshot}`}
                        alt={`${agent.name} preview`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <img
                      src={`data:image/jpeg;base64,${agent.screenshot}`}
                      alt={`${agent.name} preview`}
                      className="w-full h-full object-cover"
                    />
                  )
                ) : (
                  <span className="text-xs text-muted-foreground">No preview</span>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${STATUS_COLORS[agent.status] ?? 'bg-gray-400'}`} />
                  <span className="font-semibold break-words">{agent.name}</span>
                  <span className="text-xs text-muted-foreground">#{agent.id}</span>
                  {agent.phoneNumber && (
                    <span className="text-xs font-mono bg-muted px-2 py-0.5 rounded-full">{agent.phoneNumber}</span>
                  )}
                  <span className="text-xs text-muted-foreground capitalize">{agent.status.toLowerCase()}</span>
                  {agent.activeJobCount > 0 && (
                    <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full">
                      {agent.activeJobCount} active
                    </span>
                  )}
                  {agent.warmMode && (
                    <span className="text-xs bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded-full font-medium">
                      Warm Mode
                    </span>
                  )}
                  {agent.isWarmed && (
                    <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-medium">
                      Warmed
                    </span>
                  )}
                  {agent.validationOnly && (
                    <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded-full font-medium">
                      Validation
                    </span>
                  )}
                  {agent.status === 'RESTRICTED' && (
                    <span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full font-medium">
                      Restricted{agent.restrictionCount > 0 ? ` #${agent.restrictionCount}` : ''}
                    </span>
                  )}
                </div>
                {agent.status === 'RESTRICTED' && (
                  <div className="text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded px-3 py-2 space-y-1">
                    <div className="font-medium">
                      WhatsApp account restricted — new chats blocked on this linked device.
                    </div>
                    <div>
                      {agent.restrictedUntil
                        ? <>Sends paused until <span className="font-mono">{new Date(agent.restrictedUntil).toLocaleString()}</span>. Existing chats can still be polled for replies.</>
                        : 'Sends paused.'}
                    </div>
                  </div>
                )}
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <div>Profile: <span className="font-mono break-all">{agent.profilePath}</span></div>
                  <div>Department: {agent.departmentName ?? 'Shared pool'}</div>
                  <div>
                    Daily cap:{' '}
                    <span className="text-foreground font-medium">{agent.dailySendCap ?? config?.defaultDailySendCap ?? 150}</span> msgs/day
                    {' · '}
                    <span className={
                      Math.max(0, (agent.dailySendCap ?? config?.defaultDailySendCap ?? 150) - agent.sentToday) === 0
                        ? 'text-red-600 font-medium'
                        : 'text-green-700 font-medium'
                    }>
                      {Math.max(0, (agent.dailySendCap ?? config?.defaultDailySendCap ?? 150) - agent.sentToday)} remaining today
                    </span>
                  </div>
                  <div>
                    Break: every{' '}
                    <span className="text-foreground font-medium">{agent.breakEvery ?? config?.defaultBreakEvery ?? 30}</span> msgs,{' '}
                    <span className="text-foreground font-medium">{Math.round((agent.breakMinMs ?? (config ? config.defaultBreakMinSec * 1000 : 180000)) / 1000)}</span>–
                    <span className="text-foreground font-medium">{Math.round((agent.breakMaxMs ?? (config ? config.defaultBreakMaxSec * 1000 : 480000)) / 1000)}</span>s
                  </div>
                  <div>
                    Typing:{' '}
                    <span className="text-foreground font-medium">{agent.typeDelayMinMs ?? config?.defaultTypeDelayMin ?? 80}</span>–
                    <span className="text-foreground font-medium">{agent.typeDelayMaxMs ?? config?.defaultTypeDelayMax ?? 180}</span>ms/key
                  </div>
                </div>
                {['QR', 'STARTING'].includes(agent.status) && (
                  <div className="text-xs text-yellow-700 bg-yellow-50 border border-yellow-200 rounded px-3 py-2">
                    {agent.status === 'QR'
                      ? <>QR code visible — click <button type="button" onClick={() => setQrAgent(agent)} className="font-medium underline">Scan QR</button> to enlarge.</>
                      : <>Browser starting — <button type="button" onClick={() => setQrAgent(agent)} className="font-medium underline">Scan QR</button> if a QR code appears.</>}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {['QR', 'STARTING'].includes(agent.status) && (
                  <button
                    type="button"
                    onClick={() => setQrAgent(agent)}
                    className="bg-yellow-500 text-black text-sm px-3 py-1.5 rounded-md hover:bg-yellow-400"
                  >
                    Scan QR
                  </button>
                )}
                {agent.status === 'RESTRICTED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => retryMutation.mutate(agent.id)}
                      disabled={retryMutation.isPending}
                      className="bg-orange-500 text-white text-sm px-3 py-1.5 rounded-md hover:bg-orange-400 disabled:opacity-50"
                    >
                      {retryMutation.isPending ? 'Retrying…' : 'Retry now'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Clear restriction for this agent?',
                          description: 'Use only after the account has recovered on the phone.',
                          confirmLabel: 'Clear restriction',
                          destructive: true,
                        })
                        if (!ok) return
                        clearRestrictionMutation.mutate(agent.id)
                      }}
                      disabled={clearRestrictionMutation.isPending}
                      className="border border-orange-200 text-orange-700 text-sm px-3 py-1.5 rounded-md hover:bg-orange-50 disabled:opacity-50"
                    >
                      Clear restriction
                    </button>
                  </>
                )}
                {agent.status !== 'OFFLINE' && (
                  <button
                    type="button"
                    onClick={() => refreshScreenshotMutation.mutate(agent.id)}
                    disabled={refreshScreenshotMutation.isPending}
                    className="border text-sm px-3 py-1.5 rounded-md hover:bg-accent disabled:opacity-50"
                  >
                    {refreshScreenshotMutation.isPending ? 'Refreshing…' : 'Refresh preview'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleEdit(agent)}
                  className="border text-sm px-3 py-1.5 rounded-md hover:bg-accent"
                >
                  Edit
                </button>
                {['OFFLINE', 'STARTING', 'ERROR'].includes(agent.status) ? (
                  <button
                    type="button"
                    onClick={() => startMutation.mutate(agent.id)}
                    disabled={startMutation.isPending}
                    className="bg-primary text-primary-foreground text-sm px-3 py-1.5 rounded-md disabled:opacity-50"
                  >
                    {agent.status === 'STARTING' ? 'Restart' : agent.status === 'ERROR' ? 'Retry' : 'Start'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => stopMutation.mutate(agent.id)}
                    disabled={stopMutation.isPending}
                    className="border text-sm px-3 py-1.5 rounded-md disabled:opacity-50"
                  >
                    Stop
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Delete this agent?',
                      description: 'This removes the agent configuration. Make sure it is offline first.',
                      confirmLabel: 'Delete',
                      destructive: true,
                    })
                    if (!ok) return
                    deleteMutation.mutate(agent.id)
                  }}
                  disabled={agent.status !== 'OFFLINE' || deleteMutation.isPending}
                  className="text-red-600 border border-red-200 text-sm px-3 py-1.5 rounded-md disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
